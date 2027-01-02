/**
 * Real OS / Mobile Web Push Notification Service (like web.whatsapp.com).
 * Uses standard Web Push (VAPID) + Service Worker `push` events so alerts arrive
 * even when the browser tab or installed PWA is closed.
 */
const crypto = require('crypto');
const { dbHelper } = require('../database/db');

let configured = false;
let vapidPublicKey = '';
let webpushPromise = null;

const getWebPush = async () => {
  if (!webpushPromise) {
    webpushPromise = import('web-push').then((mod) => mod.default || mod);
  }
  return webpushPromise;
};

const ensureConfigured = async () => {
  const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || `mailto:${process.env.EMAIL_USER || 'zentrio3.contact@gmail.com'}`).trim();
  if (configured) return Boolean(vapidPublicKey);
  if (pub && priv) {
    try {
      const webpush = await getWebPush();
      webpush.setVapidDetails(subject, pub, priv);
      vapidPublicKey = pub;
      configured = true;
      return true;
    } catch (err) {
      console.warn('⚠️ [PushService] Invalid VAPID keys:', err.message);
    }
  }
  configured = true;
  return false;
};

const getPublicKey = () => {
  if (vapidPublicKey) return vapidPublicKey;
  const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  return pub && priv ? pub : '';
};

const subscriptionId = (endpoint) =>
  `sub_${crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 24)}`;

const sendToSubscription = async (subRecord, payloadObj) => {
  if (!(await ensureConfigured()) || !vapidPublicKey) return false;
  const sub = subRecord?.subscription;
  if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return false;

  try {
    const webpush = await getWebPush();
    await webpush.sendNotification(sub, JSON.stringify(payloadObj), { TTL: 86400 });
    return true;
  } catch (err) {
    const code = err?.statusCode || err?.status;
    if (code === 404 || code === 410) {
      // Expired or revoked browser subscription — clean it up
      await dbHelper.pushSubscriptions.delete(subRecord.id).catch(() => {});
    }
    return false;
  }
};

/**
 * Send a real push notification to all subscriptions matching a predicate.
 */
async function sendPushMatching(predicate, payload) {
  if (!(await ensureConfigured()) || !vapidPublicKey) return 0;
  try {
    const all = await dbHelper.pushSubscriptions.find();
    const targets = all.filter(predicate);
    if (targets.length === 0) return 0;

    const fullPayload = {
      title: String(payload.title || 'Zentrio'),
      body: String(payload.body || 'New update in your workspace.'),
      icon: '/android-chrome-192x192.png?v=5',
      badge: '/favicon-48x48.png?v=5',
      tag: String(payload.tag || 'zentrio-alert'),
      url: String(payload.url || '/admin/'),
      timestamp: Date.now(),
    };

    const results = await Promise.all(targets.map((s) => sendToSubscription(s, fullPayload)));
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}

async function sendPushToAdmins(payload, excludeEmail = '') {
  const skip = String(excludeEmail || '').trim().toLowerCase();
  return sendPushMatching(
    (s) =>
      String(s.role || '').toLowerCase() === 'admin' &&
      (!skip || String(s.email || '').toLowerCase() !== skip),
    payload
  );
}

async function sendPushToUser(userIdOrEmail, payload) {
  const target = String(userIdOrEmail || '').trim().toLowerCase();
  if (!target) return 0;
  return sendPushMatching(
    (s) =>
      String(s.userId || '').toLowerCase() === target ||
      String(s.email || '').toLowerCase() === target,
    payload
  );
}

/**
 * Save both an in-app notification record AND send a real OS/mobile push notification.
 */
async function notifyUserAndPush({ userId, targetRole, title, message, url = '/admin/', tag = 'zentrio-alert', excludeEmail = '' }) {
  try {
    const notif = {
      id: `NTF-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      userId: userId || '',
      targetRole: targetRole || 'client',
      title,
      message,
      read: false,
      createdAt: new Date().toISOString(),
    };
    await dbHelper.notifications.save(notif.id, notif);
  } catch {}

  if (targetRole === 'admin') {
    await sendPushToAdmins({ title, body: message, url, tag }, excludeEmail);
  } else if (userId) {
    await sendPushToUser(userId, { title, body: message, url, tag });
  }
}

module.exports = {
  getPublicKey,
  subscriptionId,
  sendPushToAdmins,
  sendPushToUser,
  notifyUserAndPush,
};
