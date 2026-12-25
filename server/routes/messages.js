const express = require('express');
const router = express.Router();
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { dbHelper } = require('../database/db');
const { authenticate, requireRole, isAdminUser, isSafeHttpUrl, csrfCheck, writeAuditLog } = require('../middleware/security');
const cloudinary = require('../services/cloudinaryService');
const { notifyUserAndPush } = require('../services/pushService');

// Temporary media storage (auto-pruned after 24 hours)
const CHAT_TEMP_DIR = path.join(os.tmpdir(), 'zentrio-chat-temp');
const CHAT_MEDIA_TTL_MS = 24 * 60 * 60 * 1000;

try {
  fs.mkdirSync(CHAT_TEMP_DIR, { recursive: true });
} catch {}

const cleanupExpiredChatMedia = () => {
  try {
    if (!fs.existsSync(CHAT_TEMP_DIR)) return;
    const now = Date.now();
    for (const file of fs.readdirSync(CHAT_TEMP_DIR)) {
      const fp = path.join(CHAT_TEMP_DIR, file);
      try {
        const stat = fs.statSync(fp);
        if (now - stat.mtimeMs > CHAT_MEDIA_TTL_MS) {
          fs.unlinkSync(fp);
        }
      } catch {}
    }
  } catch {}
};

// Periodically prune expired temp media files
setInterval(cleanupExpiredChatMedia, 30 * 60 * 1000).unref();

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const AUDIO_EXTS = new Set(['.webm', '.ogg', '.mp4', '.m4a', '.wav']);

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const isImage = IMAGE_EXTS.has(ext) && mime.startsWith('image/');
    const isAudio = AUDIO_EXTS.has(ext) && (mime.startsWith('audio/') || mime === 'video/webm');
    if (!isImage && !isAudio) {
      return cb(new Error('Only image files (PNG, JPG, WEBP, GIF) and recorded audio (WEBM, OGG, MP4, M4A, WAV) are allowed.'));
    }
    return cb(null, true);
  }
});

const getClientConversationId = (emailOrId) => `client:${String(emailOrId || '').trim().toLowerCase()}`;

// Upload temporary image or voice-note audio for messaging
router.post('/upload', authenticate, csrfCheck, (req, res, next) => {
  chatUpload.single('media')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    cleanupExpiredChatMedia();
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No media file provided.' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const isImage = IMAGE_EXTS.has(ext);
    const kind = isImage ? 'image' : 'audio';

    // Validate image magic bytes to block disguised scripts/HTML
    if (isImage) {
      const buf = req.file.buffer;
      const validPng = ext === '.png' && buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50;
      const validJpg = (ext === '.jpg' || ext === '.jpeg') && buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8;
      const validGif = ext === '.gif' && buf.length >= 6 && buf.subarray(0, 3).toString('ascii') === 'GIF';
      const validWebp = ext === '.webp' && buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF';
      if (!validPng && !validJpg && !validGif && !validWebp) {
        return res.status(400).json({ success: false, message: 'Invalid image file content.' });
      }
    }

    const token = crypto.randomBytes(10).toString('hex');
    const storedName = `${kind}-${Date.now()}-${token}${ext}`;
    const mimeType = req.file.mimetype || (isImage ? 'image/png' : 'audio/webm');
    let mediaUrl = `/api/messages/media/${storedName}`;
    let storageProvider = 'temp';

    if (cloudinary.isConfigured()) {
      try {
        const up = await cloudinary.uploadBuffer(req.file.buffer, {
          filename: storedName,
          mimeType,
          folder: isImage ? 'zentrio/chat/images' : 'zentrio/chat/audio',
          resourceType: isImage ? 'image' : 'video'
        });
        if (up?.url) {
          mediaUrl = up.url;
          storageProvider = 'cloudinary';
        }
      } catch (cloudErr) {
        console.warn('⚠️ Cloudinary chat upload failed, using temp fallback:', cloudErr.message);
      }
    }

    if (storageProvider === 'temp') {
      fs.mkdirSync(CHAT_TEMP_DIR, { recursive: true });
      fs.writeFileSync(path.join(CHAT_TEMP_DIR, storedName), req.file.buffer);
    }

    const expiresAt = storageProvider === 'cloudinary'
      ? null
      : new Date(Date.now() + CHAT_MEDIA_TTL_MS).toISOString();
    return res.status(201).json({
      success: true,
      attachment: {
        type: kind,
        url: mediaUrl,
        storageProvider,
        fileName: path.basename(req.file.originalname || storedName).slice(0, 80),
        mimeType,
        size: req.file.size || req.file.buffer.length,
        ...(expiresAt ? { expiresAt } : {})
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to store temporary media.' });
  }
});

// Stream temporary chat image/audio (authenticated, scoped to admins or thread participant)
router.get('/media/:filename', authenticate, async (req, res) => {
  try {
    cleanupExpiredChatMedia();
    const safeName = path.basename(String(req.params.filename || ''));
    if (!safeName || safeName !== req.params.filename) {
      return res.status(400).json({ success: false, message: 'Invalid media filename.' });
    }
    const filePath = path.join(CHAT_TEMP_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'This temporary media file has expired or been removed.' });
    }

    if (!isAdminUser(req.user)) {
      const targetUrl = `/api/messages/media/${safeName}`;
      const messages = await dbHelper.messages.find();
      const uid = String(req.user.id || '').toLowerCase();
      const uemail = String(req.user.email || '').toLowerCase();
      const ownConv = getClientConversationId(uemail);
      const allowed = messages.some((m) => {
        if (!m?.attachment || m.attachment.url !== targetUrl) return false;
        const conv = String(m.conversationId || '').toLowerCase();
        const sid = String(m.senderId || '').toLowerCase();
        const rid = String(m.recipientId || '').toLowerCase();
        return conv === ownConv || sid === uid || sid === uemail || rid === uid || rid === uemail;
      });
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.sendFile(filePath);
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to load media file.' });
  }
});

// List conversations summary (Admins see all client threads; Clients see their shared Admin Desk thread)
router.get('/conversations', authenticate, async (req, res) => {
  try {
    cleanupExpiredChatMedia();
    const [messages, users] = await Promise.all([
      dbHelper.messages.find(),
      dbHelper.users.find()
    ]);

    const sorted = [...messages].sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );

    if (isAdminUser(req.user)) {
      const threadMap = new Map();
      // Seed threads for all registered clients so admins can start a chat anytime
      for (const u of users) {
        if (String(u.role || '').toLowerCase() !== 'client') continue;
        const cid = getClientConversationId(u.email || u.id);
        threadMap.set(cid, {
          conversationId: cid,
          clientEmail: u.email,
          clientName: u.username || u.name || u.email,
          lastMessage: '',
          lastMessageAt: null,
          lastSenderRole: '',
          count: 0
        });
      }
      for (const m of sorted) {
        const convId = m.conversationId || (
          String(m.senderRole || '').toLowerCase() === 'client'
            ? getClientConversationId(m.senderId)
            : (String(m.recipientId || '').includes('@') ? getClientConversationId(m.recipientId) : '')
        );
        if (!convId || !convId.startsWith('client:')) continue;
        const email = convId.slice('client:'.length);
        const existing = threadMap.get(convId) || {
          conversationId: convId,
          clientEmail: email,
          clientName: m.senderRole === 'client' ? m.senderName : email,
          lastMessage: '',
          lastMessageAt: null,
          lastSenderRole: '',
          count: 0
        };
        if (!existing.lastMessageAt) {
          existing.lastMessage = m.content || (m.attachment?.type === 'audio' ? 'Voice message' : m.attachment?.type === 'image' ? 'Image attachment' : '');
          existing.lastMessageAt = m.timestamp;
          existing.lastSenderRole = m.senderRole || '';
        }
        existing.count += 1;
        threadMap.set(convId, existing);
      }

      const conversations = Array.from(threadMap.values()).sort(
        (a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()
      );
      return res.json({ success: true, conversations });
    }

    const ownConv = getClientConversationId(req.user.email || req.user.id);
    const ownMsgs = sorted.filter(
      (m) =>
        m.conversationId === ownConv ||
        String(m.senderId || '').toLowerCase() === String(req.user.email || '').toLowerCase() ||
        String(m.recipientId || '').toLowerCase() === String(req.user.email || '').toLowerCase()
    );
    return res.json({
      success: true,
      conversations: [
        {
          conversationId: ownConv,
          clientEmail: req.user.email,
          clientName: 'Zentrio Admin Team',
          lastMessage: ownMsgs[0]?.content || (ownMsgs[0]?.attachment?.type === 'audio' ? 'Voice message' : ownMsgs[0]?.attachment?.type === 'image' ? 'Image attachment' : ''),
          lastMessageAt: ownMsgs[0]?.timestamp || null,
          lastSenderRole: ownMsgs[0]?.senderRole || '',
          count: ownMsgs.length
        }
      ]
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load conversations.' });
  }
});

// Get chat messages (All admins can access all client threads; Client sees only own thread; Worker sees internal-team/own)
router.get('/', authenticate, async (req, res) => {
  try {
    cleanupExpiredChatMedia();
    const messages = await dbHelper.messages.find();
    const convFilter = String(req.query?.conversationId || '').trim().toLowerCase();

    let scoped;
    if (isAdminUser(req.user)) {
      scoped = convFilter
        ? messages.filter((m) => {
            const conv = String(m.conversationId || '').toLowerCase();
            if (conv) return conv === convFilter;
            const targetEmail = convFilter.startsWith('client:') ? convFilter.slice(7) : convFilter;
            return String(m.senderId || '').toLowerCase() === targetEmail ||
                   String(m.recipientId || '').toLowerCase() === targetEmail;
          })
        : messages;
    } else if (String(req.user.role || '').toLowerCase() === 'worker') {
      const uid = String(req.user.id || '').toLowerCase();
      const uemail = String(req.user.email || '').toLowerCase();
      scoped = messages.filter((m) => {
        const sid = String(m.senderId || '').toLowerCase();
        const rid = String(m.recipientId || '').toLowerCase();
        if (sid === uid || sid === uemail || rid === uid || rid === uemail) return true;
        return rid === 'internal-team' || rid === 'team' || rid === 'general';
      });
    } else {
      const uid = String(req.user.id || '').toLowerCase();
      const uemail = String(req.user.email || '').toLowerCase();
      const ownConv = getClientConversationId(uemail);
      scoped = messages.filter((m) => {
        const conv = String(m.conversationId || '').toLowerCase();
        const sid = String(m.senderId || '').toLowerCase();
        const rid = String(m.recipientId || '').toLowerCase();
        return conv === ownConv || sid === uid || sid === uemail || rid === uid || rid === uemail;
      });
    }

    const sorted = [...scoped].sort(
      (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
    );
    return res.json({ success: true, messages: sorted });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load messages.' });
  }
});

// Create new chat message (text, image, or recorded audio attachment)
router.post('/', authenticate, csrfCheck, async (req, res) => {
  try {
    const body = req.body || {};
    const content = String(body.content || '').trim();
    const rawAttachment = body.attachment && typeof body.attachment === 'object' ? body.attachment : null;

    let attachment = null;
    const isAllowedMediaUrl = (u) =>
      typeof u === 'string' &&
      (u.startsWith('/api/messages/media/') || u.startsWith('https://res.cloudinary.com/'));

    if (rawAttachment && isAllowedMediaUrl(rawAttachment.url)) {
      const type = rawAttachment.type === 'audio' ? 'audio' : 'image';
      const parsedDuration = rawAttachment.durationSec !== undefined && rawAttachment.durationSec !== null
        ? Math.max(0, Math.min(600, Number(rawAttachment.durationSec) || 0))
        : 0;
      attachment = {
        type,
        url: rawAttachment.url,
        fileName: String(rawAttachment.fileName || type).slice(0, 80),
        mimeType: String(rawAttachment.mimeType || (type === 'audio' ? 'audio/webm' : 'image/png')).slice(0, 60),
        size: Math.max(0, Number(rawAttachment.size) || 0),
        ...(type === 'audio' && parsedDuration > 0 ? { durationSec: parsedDuration } : {}),
        ...(rawAttachment.expiresAt ? { expiresAt: rawAttachment.expiresAt } : {})
      };
    }

    if (!content && !attachment) {
      return res.status(400).json({ success: false, message: 'Message text or media attachment is required.' });
    }

    const isAdmin = isAdminUser(req.user);
    const role = String(req.user.role || 'client').toLowerCase();
    const callerEmail = String(req.user.email || req.user.id || '').toLowerCase();

    let conversationId = '';
    let recipientId = String(body.recipientId || 'admin_team').trim();
    if (role === 'client') {
      conversationId = getClientConversationId(callerEmail);
      recipientId = 'admin_team';
    } else if (isAdmin) {
      const requestedConv = String(body.conversationId || '').trim().toLowerCase();
      if (requestedConv.startsWith('client:')) {
        conversationId = requestedConv;
        recipientId = requestedConv.slice('client:'.length);
      } else if (recipientId.includes('@')) {
        conversationId = getClientConversationId(recipientId);
      }
    }

    const message = {
      id: `cht${Date.now().toString(36)}${Math.floor(100 + Math.random() * 900)}`,
      conversationId,
      senderId: isAdmin && body.senderId ? String(body.senderId).trim() : (req.user.id || req.user.email),
      senderName: isAdmin && body.senderName ? String(body.senderName).trim() : (req.user.username || req.user.name || req.user.email),
      senderRole: isAdmin ? 'admin' : role,
      recipientId,
      content: content.slice(0, 4000),
      ...(attachment ? { attachment } : {}),
      timestamp: new Date().toISOString()
    };
    await dbHelper.messages.save(message.id, message);

    // Fire real OS / mobile push notification (like web.whatsapp.com)
    const preview = message.content
      ? message.content.slice(0, 120)
      : (attachment?.type === 'audio' ? '🎤 Sent a voice message' : attachment?.type === 'image' ? '📷 Sent an image' : 'New message');
    if (isAdmin && recipientId && recipientId !== 'admin_team' && recipientId !== 'internal-team') {
      notifyUserAndPush({
        userId: recipientId,
        targetRole: 'client',
        title: `Message from ${message.senderName || 'Zentrio Admin'}`,
        message: preview,
        tag: `chat-${conversationId || recipientId}`,
        url: '/admin/'
      }).catch(() => {});
    } else if (!isAdmin) {
      notifyUserAndPush({
        userId: 'admin_team',
        targetRole: 'admin',
        title: `${message.senderName || 'Client'}`,
        message: preview,
        tag: `chat-${conversationId || message.senderId}`,
        url: '/admin/',
        excludeEmail: callerEmail
      }).catch(() => {});
    }

    writeAuditLog(
      message.senderId || 'USER',
      req.user.email || req.user.id || 'unknown',
      'CHAT_MESSAGE_SENT',
      `Sent ${attachment ? attachment.type + ' ' : ''}message to ${conversationId || recipientId}`,
      req
    ).catch(() => {});

    return res.json({ success: true, message });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to send message.' });
  }
});

let activeMeeting = null;

// GET current active team meeting
router.get('/meeting', authenticate, (req, res) => {
  return res.json({ success: true, meeting: activeMeeting });
});

// POST start meeting (Admin only, validated http/https URL)
router.post('/meeting/start', authenticate, requireRole('admin'), csrfCheck, (req, res) => {
  const { platform, url } = req.body || {};
  if (!url || !isSafeHttpUrl(url)) {
    return res.status(400).json({ success: false, message: 'A valid http(s) meeting URL is required.' });
  }
  const starterName = req.user.username || req.user.name || req.user.email;
  const safePlatform = ['google', 'zoom', 'teams'].includes(String(platform || '').toLowerCase())
    ? String(platform).toLowerCase()
    : 'google';
  activeMeeting = {
    platform: safePlatform,
    url: String(url).trim(),
    startedAt: new Date().toISOString(),
    startedBy: starterName
  };

  writeAuditLog(
    req.user.id || req.user.email,
    req.user.email,
    'MEETING_STARTED',
    `Host initiated ${safePlatform} conference session: ${activeMeeting.url}`,
    req
  ).catch(() => {});

  return res.json({ success: true, meeting: activeMeeting });
});

// POST end meeting (Admin only)
router.post('/meeting/end', authenticate, requireRole('admin'), csrfCheck, (req, res) => {
  activeMeeting = null;
  return res.json({ success: true, message: 'Meeting ended' });
});

module.exports = router;
