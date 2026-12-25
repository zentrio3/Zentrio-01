const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { dbHelper, bucket } = require('../database/db');
const cloudinary = require('../services/cloudinaryService');
const emailService = require('../services/emailService');
const {
  JWT_SECRET,
  authenticate,
  csrfCheck,
  requireRole,
  isAdminUser,
  validateEmail,
  validatePhone,
  getPasswordPolicyError,
  getAuthCookieOptions,
  writeAuditLog
} = require('../middleware/security');
const {
  sanitizeUserResponse,
  mergePreferences
} = require('../utils/userProfile');

const MOCK_DIR = process.env.VERCEL ? '/tmp' : path.resolve(__dirname, '../../database/backups');
const MOCK_AUDIT_PATH = path.join(MOCK_DIR, 'audit_logs.json');
const AVATAR_UPLOADS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, '..', 'uploads');

try {
  if (!fs.existsSync(AVATAR_UPLOADS_DIR)) {
    fs.mkdirSync(AVATAR_UPLOADS_DIR, { recursive: true });
  }
} catch (e) {}

const AVATAR_ALLOWED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (!AVATAR_ALLOWED_EXTS.has(ext) || !mime.startsWith('image/')) {
      return cb(new Error('Only PNG, JPG, JPEG, and WEBP image files up to 5MB are allowed for profile pictures.'));
    }
    return cb(null, true);
  }
});

const isValidOptionalUrl = (val) => {
  if (!val) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

const loadAuthenticatedUserRecord = async (req) => {
  const user = await dbHelper.users.findById(req.user.id || req.user.email);
  return user || null;
};

// Get audit logs (Admin only)
router.get('/audit-logs', authenticate, requireRole('admin'), async (req, res) => {
  try {
    const { db } = require('../database/db');
    if (db) {
      const snapshot = await db.collection('audit_logs').orderBy('timestamp', 'desc').limit(200).get();
      const logs = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          timestamp: data.timestamp ? (data.timestamp.toDate ? data.timestamp.toDate() : data.timestamp) : new Date()
        };
      });
      return res.json({ success: true, logs });
    } else {
      const logs = fs.existsSync(MOCK_AUDIT_PATH) ? JSON.parse(fs.readFileSync(MOCK_AUDIT_PATH, 'utf8')) : [];
      const sorted = [...logs].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 200);
      return res.json({ success: true, logs: sorted });
    }
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Get users (Admins get full sanitized records; non-admins get self + minimal team directory)
router.get('/', authenticate, async (req, res) => {
  try {
    const dbUsers = await dbHelper.users.find();
    if (isAdminUser(req.user)) {
      const users = dbUsers.map((u) => {
        const { password, ...rest } = u;
        return rest;
      });
      return res.json({ success: true, users });
    }

    const callerId = String(req.user.id || '').toLowerCase();
    const callerEmail = String(req.user.email || '').toLowerCase();
    const scopedUsers = dbUsers
      .filter((u) => {
        const uid = String(u.id || '').toLowerCase();
        const uemail = String(u.email || '').toLowerCase();
        const urole = String(u.role || '').toLowerCase();
        return uid === callerId || uemail === callerEmail || urole === 'admin' || urole === 'worker';
      })
      .map((u) => {
        const uid = String(u.id || '').toLowerCase();
        const uemail = String(u.email || '').toLowerCase();
        if (uid === callerId || uemail === callerEmail) {
          const { password, ...selfRest } = u;
          return selfRest;
        }
        return {
          id: u.id,
          username: u.username || u.name,
          name: u.name || u.username,
          role: u.role,
          avatar: u.avatar || u.photoURL || ''
        };
      });

    return res.json({ success: true, users: scopedUsers });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load users.' });
  }
});

// Get current user's full sanitized profile
router.get('/profile', authenticate, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    return res.json({
      success: true,
      user: {
        ...sanitizeUserResponse(user),
        currentSessionId: req.sessionId || null
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load profile.' });
  }
});

// Update current user's profile (strictly scoped to req.user)
router.put('/profile', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const body = req.body || {};
    const firstName = String(body.firstName ?? user.firstName ?? '').trim();
    const lastName = String(body.lastName ?? user.lastName ?? '').trim();
    const mobile = String(body.mobile ?? body.phoneNumber ?? user.mobile ?? '').trim();
    const alternatePhone = String(body.alternatePhone ?? user.alternatePhone ?? '').trim();
    const accountType = String(body.accountType ?? user.accountType ?? 'individual').trim().toLowerCase();
    const organization = String(body.organization ?? body.companyName ?? user.organization ?? user.companyName ?? '').trim();
    const designation = String(body.designation ?? user.designation ?? '').trim();
    const industry = String(body.industry ?? user.industry ?? '').trim();
    const country = String(body.country ?? user.country ?? '').trim();
    const state = String(body.state ?? user.state ?? '').trim();
    const city = String(body.city ?? user.city ?? '').trim();
    const postalCode = String(body.postalCode ?? user.postalCode ?? '').trim();
    const website = String(body.website ?? user.website ?? '').trim();
    const linkedinProfile = String(body.linkedinProfile ?? user.linkedinProfile ?? '').trim();
    const businessDescription = String(body.businessDescription ?? user.businessDescription ?? '').trim();

    if (!firstName || firstName.length < 1 || firstName.length > 60) {
      return res.status(400).json({ success: false, field: 'firstName', message: 'First name is required (1–60 characters).' });
    }
    if (!lastName || lastName.length < 1 || lastName.length > 60) {
      return res.status(400).json({ success: false, field: 'lastName', message: 'Last name is required (1–60 characters).' });
    }
    if (mobile && !validatePhone(mobile)) {
      return res.status(400).json({ success: false, field: 'mobile', message: 'Please enter a valid primary phone number (7–15 digits).' });
    }
    if (alternatePhone && !validatePhone(alternatePhone)) {
      return res.status(400).json({ success: false, field: 'alternatePhone', message: 'Please enter a valid alternate phone number (7–15 digits).' });
    }
    if (!['individual', 'organization'].includes(accountType)) {
      return res.status(400).json({ success: false, field: 'accountType', message: 'Account type must be Individual or Organization.' });
    }
    if (accountType === 'organization' && organization.length < 2) {
      return res.status(400).json({ success: false, field: 'organization', message: 'Organization name is required for organization accounts.' });
    }
    if (postalCode && !/^[A-Za-z0-9\s-]{3,12}$/.test(postalCode)) {
      return res.status(400).json({ success: false, field: 'postalCode', message: 'Postal code must be 3–12 alphanumeric characters.' });
    }
    if (!isValidOptionalUrl(website)) {
      return res.status(400).json({ success: false, field: 'website', message: 'Website must be a valid http(s) URL.' });
    }
    if (!isValidOptionalUrl(linkedinProfile)) {
      return res.status(400).json({ success: false, field: 'linkedinProfile', message: 'LinkedIn profile must be a valid http(s) URL.' });
    }
    if (businessDescription.length > 1000) {
      return res.status(400).json({ success: false, field: 'businessDescription', message: 'Business description cannot exceed 1000 characters.' });
    }

    const fullName = `${firstName} ${lastName}`.trim();
    user.firstName = firstName;
    user.lastName = lastName;
    user.name = fullName;
    user.username = fullName;
    user.mobile = mobile;
    user.phoneNumber = mobile;
    user.alternatePhone = alternatePhone;
    user.accountType = accountType;
    user.organization = organization;
    user.companyName = organization;
    user.designation = designation;
    user.industry = industry;
    user.country = country;
    user.state = state;
    user.city = city;
    user.postalCode = postalCode;
    user.website = website;
    user.linkedinProfile = linkedinProfile;
    user.businessDescription = businessDescription;
    user.updatedAt = new Date().toISOString();

    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(user.id || user.email, user.email, 'PROFILE_UPDATED', 'Updated account profile details', req);

    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: {
        ...sanitizeUserResponse(user),
        currentSessionId: req.sessionId || null
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to update profile.' });
  }
});

// Secure profile picture upload (image-only, max 5MB)
router.post('/profile/avatar', authenticate, csrfCheck, (req, res, next) => {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file provided.' });
    }
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const ext = path.extname(req.file.originalname || '.png').toLowerCase();
    const safeUserId = String(user.id || 'user').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `avatar-${safeUserId}-${Date.now()}${ext}`;
    let finalUrl = `/uploads/${fileName}`;
    let storedInCloudinary = false;
    let storedInFirebase = false;

    if (cloudinary.isConfigured()) {
      try {
        const up = await cloudinary.uploadBuffer(req.file.buffer, {
          filename: fileName,
          mimeType: req.file.mimetype,
          folder: 'zentrio/avatars',
          resourceType: 'image'
        });
        if (up?.url) {
          finalUrl = up.url;
          storedInCloudinary = true;
        }
      } catch (e) {
        console.warn('Avatar Cloudinary upload fallback:', e.message);
      }
    }

    if (!storedInCloudinary && bucket) {
      try {
        const firebaseFile = bucket.file(`avatars/${fileName}`);
        await firebaseFile.save(req.file.buffer, {
          metadata: {
            contentType: req.file.mimetype,
            metadata: { userId: user.id || user.email }
          }
        });
        const [signedUrl] = await firebaseFile.getSignedUrl({
          action: 'read',
          expires: Date.now() + 365 * 24 * 60 * 60 * 1000
        });
        finalUrl = signedUrl;
        storedInFirebase = true;
      } catch (e) {
        console.warn('Avatar Firebase upload fallback to local:', e.message);
      }
    }

    if (!storedInCloudinary && !storedInFirebase) {
      fs.writeFileSync(path.join(AVATAR_UPLOADS_DIR, fileName), req.file.buffer);
    }

    user.photoURL = finalUrl;
    user.profilePicture = finalUrl;
    user.avatar = finalUrl;
    user.updatedAt = new Date().toISOString();
    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(user.id || user.email, user.email, 'AVATAR_UPDATED', 'Updated profile picture', req);

    return res.json({
      success: true,
      message: 'Profile picture updated successfully.',
      photoURL: finalUrl,
      user: sanitizeUserResponse(user)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to upload profile picture.' });
  }
});

// Request email address change (sends 6-digit OTP to the new email)
router.post('/profile/email-change-request', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    const newEmail = String(req.body?.newEmail || '').trim().toLowerCase();
    if (!newEmail || !validateEmail(newEmail)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid new email address.' });
    }
    if (newEmail === String(user.email || '').toLowerCase()) {
      return res.status(400).json({ success: false, message: 'New email address matches your current email.' });
    }

    const existing = await dbHelper.users.findOne('email', newEmail);
    if (existing && String(existing.id || '') !== String(user.id || '')) {
      return res.status(409).json({ success: false, message: 'This email address is already associated with another account.' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = await bcrypt.hash(otp, 10);
    const otpKey = `email_change:${user.id}:${newEmail}`;
    await dbHelper.otps.save(otpKey, {
      email: otpKey,
      targetEmail: newEmail,
      userId: user.id,
      otpHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    });

    try {
      await emailService.sendVerificationOTPEmail(newEmail, user.name || user.username || 'User', otp);
    } catch (mailErr) {
      console.warn('Email change OTP dispatch warning:', mailErr.message);
    }

    await writeAuditLog(user.id || user.email, user.email, 'EMAIL_CHANGE_REQUESTED', `Requested email change verification to ${newEmail}`, req);

    return res.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${newEmail}.`,
      ...(process.env.NODE_ENV !== 'production' ? { devOtpHint: otp } : {})
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to initiate email change.' });
  }
});

// Verify OTP and complete email change
router.post('/profile/email-change-verify', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    const newEmail = String(req.body?.newEmail || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    if (!newEmail || !validateEmail(newEmail) || !otp) {
      return res.status(400).json({ success: false, message: 'New email and verification code are required.' });
    }

    const otpKey = `email_change:${user.id}:${newEmail}`;
    const record = await dbHelper.otps.findOne(otpKey);
    if (!record) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification code.' });
    }
    const expiresMs = record.expiresAt ? new Date(record.expiresAt).getTime() : 0;
    if (Date.now() > expiresMs) {
      await dbHelper.otps.delete(otpKey);
      return res.status(400).json({ success: false, message: 'Verification code has expired. Please request a new one.' });
    }
    if ((record.attempts || 0) >= 5) {
      await dbHelper.otps.delete(otpKey);
      return res.status(400).json({ success: false, message: 'Too many incorrect attempts. Please request a new code.' });
    }
    const otpOk = record.otpHash ? await bcrypt.compare(otp, record.otpHash) : false;
    if (!otpOk) {
      await dbHelper.otps.save(otpKey, { ...record, attempts: (record.attempts || 0) + 1 });
      return res.status(400).json({ success: false, message: 'Invalid verification code.' });
    }

    const duplicate = await dbHelper.users.findOne('email', newEmail);
    if (duplicate && String(duplicate.id || '') !== String(user.id || '')) {
      return res.status(409).json({ success: false, message: 'This email address is already in use.' });
    }

    const oldEmail = user.email;
    user.email = newEmail;
    user.emailVerified = true;
    user.updatedAt = new Date().toISOString();
    await dbHelper.users.save(user.id || user.email, user);
    await dbHelper.otps.delete(otpKey);

    const token = jwt.sign(
      {
        userId: user.id || user.email,
        username: user.username || user.name,
        email: user.email,
        role: user.role || 'client',
        sid: req.sessionId || crypto.randomUUID()
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.cookie('token', token, getAuthCookieOptions(req));

    await writeAuditLog(user.id || user.email, newEmail, 'EMAIL_CHANGED', `Verified and changed email from ${oldEmail} to ${newEmail}`, req);

    return res.json({
      success: true,
      message: 'Email address verified and updated successfully.',
      user: sanitizeUserResponse(user)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to verify email change.' });
  }
});

// Update personal, notification, and privacy preferences
router.put('/settings', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    const incoming = req.body?.preferences || req.body || {};
    user.preferences = mergePreferences(user.preferences || {}, incoming);
    user.updatedAt = new Date().toISOString();
    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(user.id || user.email, user.email, 'SETTINGS_UPDATED', 'Updated account & notification preferences', req);

    return res.json({
      success: true,
      message: 'Account settings saved successfully.',
      preferences: user.preferences,
      user: sanitizeUserResponse(user)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to save account settings.' });
  }
});

// Change or set password (requires current password when local password already exists)
router.post('/change-password', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (user.password) {
      if (!currentPassword) {
        return res.status(400).json({ success: false, message: 'Current password is required.' });
      }
      const matches = await bcrypt.compare(currentPassword, user.password);
      if (!matches) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
      }
    }

    const policyErr = getPasswordPolicyError(newPassword);
    if (policyErr) {
      return res.status(400).json({ success: false, message: policyErr });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.updatedAt = new Date().toISOString();
    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(user.id || user.email, user.email, 'PASSWORD_CHANGED', 'Updated account password', req);

    return res.json({
      success: true,
      message: 'Password updated successfully.',
      hasPassword: true
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to update password.' });
  }
});

// List active sessions for the current user
router.get('/sessions', authenticate, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    const revokedSet = new Set(Array.isArray(user.revokedSessionIds) ? user.revokedSessionIds : []);
    const rawSessions = Array.isArray(user.activeSessions) ? user.activeSessions : [];
    const sessions = rawSessions
      .filter((s) => s && s.sid && !revokedSet.has(s.sid))
      .map((s) => ({
        ...s,
        isCurrent: Boolean(req.sessionId && s.sid === req.sessionId)
      }));

    if (req.sessionId && !sessions.some((s) => s.sid === req.sessionId)) {
      sessions.unshift({
        sid: req.sessionId,
        userAgent: String(req.headers['user-agent'] || 'Current browser').slice(0, 180),
        ip: String(req.ip || 'current').split(',')[0].trim(),
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        isCurrent: true
      });
    }

    return res.json({ success: true, sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load active sessions.' });
  }
});

// Revoke a specific session or all other sessions
router.delete('/sessions/:sessionId', authenticate, csrfCheck, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const targetSid = String(req.params.sessionId || '').trim();
    const existingRevoked = Array.isArray(user.revokedSessionIds) ? user.revokedSessionIds : [];
    const existingSessions = Array.isArray(user.activeSessions) ? user.activeSessions : [];

    if (targetSid === 'all-other') {
      const otherSids = existingSessions
        .map((s) => s?.sid)
        .filter((sid) => sid && sid !== req.sessionId);
      user.revokedSessionIds = Array.from(new Set([...existingRevoked, ...otherSids])).slice(-50);
      user.activeSessions = existingSessions.filter((s) => s?.sid === req.sessionId);
    } else {
      if (req.sessionId && targetSid === req.sessionId) {
        return res.status(400).json({ success: false, message: 'Use Sign Out to end your current session.' });
      }
      user.revokedSessionIds = Array.from(new Set([...existingRevoked, targetSid])).slice(-50);
      user.activeSessions = existingSessions.filter((s) => s?.sid !== targetSid);
    }

    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(user.id || user.email, user.email, 'SESSION_REVOKED', `Revoked session: ${targetSid}`, req);

    return res.json({ success: true, message: 'Session revoked successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to revoke session.' });
  }
});

// Export personal information (GDPR / DPDP data portability)
router.get('/export-data', authenticate, async (req, res) => {
  try {
    const user = await loadAuthenticatedUserRecord(req);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const userIdLower = String(user.id || '').toLowerCase();
    const emailLower = String(user.email || '').toLowerCase();

    const [allProjects, allQuotations, allConsents] = await Promise.all([
      dbHelper.projects.find().catch(() => []),
      dbHelper.quotations.find().catch(() => []),
      dbHelper.consents.findByUserId(user.id || user.email).catch(() => [])
    ]);

    const myProjects = (allProjects || []).filter((p) => {
      const cid = String(p.clientId || '').toLowerCase();
      return cid === userIdLower || cid === emailLower;
    });

    const myQuotations = (allQuotations || []).filter((q) => {
      const qUid = String(q.userId || '').toLowerCase();
      const qCid = String(q.clientId || '').toLowerCase();
      const qEmail = String(q.email || '').toLowerCase();
      return qUid === userIdLower || qCid === userIdLower || qCid === emailLower || qEmail === emailLower;
    });

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      account: sanitizeUserResponse(user),
      consentRecords: allConsents || [],
      projects: myProjects,
      quotations: myQuotations
    };

    await writeAuditLog(user.id || user.email, user.email, 'DATA_EXPORTED', 'Downloaded personal information export', req);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="zentrio-personal-data-${user.id || 'account'}.json"`);
    return res.status(200).send(JSON.stringify(exportPayload, null, 2));
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to export personal information.' });
  }
});

// Admin-only: Create a new worker employee (prevents duplicate IDs & emails)
router.post('/workers', authenticate, csrfCheck, requireRole('admin'), async (req, res) => {
  try {
    const body = req.body || {};
    const id = String(body.id || '').trim();
    const username = String(body.username || body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const rawPassword = String(body.password || '');
    const pwErr = getPasswordPolicyError(rawPassword);
    if (pwErr) {
      return res.status(400).json({ success: false, field: 'password', message: pwErr });
    }
    const workerDesignation = String(body.workerDesignation || '').trim();
    const status = body.status === 'inactive' ? 'inactive' : 'active';

    if (!id || id.length < 2) {
      return res.status(400).json({ success: false, message: 'Employee ID is required.' });
    }
    if (!username || username.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'A valid employee email address is required.' });
    }

    const allUsers = await dbHelper.users.find();
    const duplicateId = allUsers.some((u) => String(u.id || '').toLowerCase() === id.toLowerCase());
    if (duplicateId) {
      return res.status(409).json({ success: false, message: `Employee ID "${id}" already exists.` });
    }
    const duplicateEmail = allUsers.some((u) => String(u.email || '').toLowerCase() === email);
    if (duplicateEmail) {
      return res.status(409).json({ success: false, message: `Email "${email}" is already in use.` });
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    const workerRecord = {
      id,
      username,
      name: username,
      email,
      password: hashedPassword,
      role: 'worker',
      workerDesignation,
      status,
      performanceScore: Number(body.performanceScore ?? 100),
      salary: Number(body.salary ?? 5000),
      joinedDate: body.joinedDate || new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString()
    };

    await dbHelper.users.save(workerRecord.id, workerRecord);
    await writeAuditLog(req.user.id || req.user.email, req.user.email, 'WORKER_CREATED', `Created worker ${workerRecord.id} (${workerRecord.email})`, req);

    const { password, ...safeWorker } = workerRecord;
    return res.status(201).json({ success: true, worker: safeWorker });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to create worker.' });
  }
});

// Admin-only: Update worker details or active/inactive status (never alters admin accounts)
router.put('/workers/:id', authenticate, csrfCheck, requireRole('admin'), async (req, res) => {
  try {
    const target = await dbHelper.users.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    if (String(target.role || '').toLowerCase() !== 'worker') {
      return res.status(403).json({ success: false, message: 'Only worker accounts can be modified here.' });
    }

    const body = req.body || {};
    const nextEmail = body.email !== undefined ? String(body.email).trim().toLowerCase() : String(target.email || '').toLowerCase();
    if (!nextEmail || !validateEmail(nextEmail)) {
      return res.status(400).json({ success: false, message: 'A valid employee email address is required.' });
    }

    const allUsers = await dbHelper.users.find();
    const emailConflict = allUsers.some(
      (u) => String(u.id || '').toLowerCase() !== String(target.id || '').toLowerCase() && String(u.email || '').toLowerCase() === nextEmail
    );
    if (emailConflict) {
      return res.status(409).json({ success: false, message: `Email "${nextEmail}" is already assigned to another account.` });
    }

    if (body.username !== undefined || body.name !== undefined) {
      const nextName = String(body.username ?? body.name).trim();
      if (nextName.length >= 2) {
        target.username = nextName;
        target.name = nextName;
      }
    }
    target.email = nextEmail;
    if (body.workerDesignation !== undefined) target.workerDesignation = String(body.workerDesignation).trim();
    if (body.status === 'active' || body.status === 'inactive') target.status = body.status;
    if (body.performanceScore !== undefined) target.performanceScore = Number(body.performanceScore);
    if (body.salary !== undefined) target.salary = Number(body.salary);
    target.updatedAt = new Date().toISOString();

    await dbHelper.users.save(target.id, target);
    await writeAuditLog(req.user.id || req.user.email, req.user.email, 'WORKER_UPDATED', `Updated worker ${target.id} (status: ${target.status || 'active'})`, req);

    const { password, ...safeWorker } = target;
    return res.json({ success: true, worker: safeWorker });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to update worker.' });
  }
});

// Admin-only: Remove a worker account (never deletes admin accounts)
router.delete('/workers/:id', authenticate, csrfCheck, requireRole('admin'), async (req, res) => {
  try {
    const target = await dbHelper.users.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    if (String(target.role || '').toLowerCase() !== 'worker') {
      return res.status(403).json({ success: false, message: 'Cannot remove non-worker accounts.' });
    }
    if (typeof dbHelper.users.delete === 'function') {
      await dbHelper.users.delete(target.id);
    } else {
      target.status = 'inactive';
      await dbHelper.users.save(target.id, target);
    }
    await writeAuditLog(req.user.id || req.user.email, req.user.email, 'WORKER_REMOVED', `Removed worker ${target.id}`, req);
    return res.json({ success: true, message: `Worker ${target.id} removed.` });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to remove worker.' });
  }
});

module.exports = router;
