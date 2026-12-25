const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const { authenticate, csrfCheck, isAdminUser, matchesWorkerIdentity } = require('../middleware/security');
const { scanDeadlineNotifications } = require('../services/workflowService');
const pushService = require('../services/pushService');

const notifBelongsToUser = (notif, user) => {
  if (!notif || !user) return false;
  if (isAdminUser(user)) {
    return notif.targetRole === 'admin' || matchesWorkerIdentity(notif.userId, user);
  }
  const role = String(user.role || 'client').toLowerCase();
  if (notif.targetRole && notif.targetRole !== role) return false;
  return matchesWorkerIdentity(notif.userId, user);
};

// Public VAPID key for registering browser/mobile Web Push notifications
router.get('/push/vapid-public-key', authenticate, (req, res) => {
  const publicKey = pushService.getPublicKey();
  return res.json({ success: true, publicKey, enabled: Boolean(publicKey) });
});

// Subscribe current device/browser for real OS/mobile push notifications
router.post('/push/subscribe', authenticate, csrfCheck, async (req, res) => {
  try {
    const subscription = req.body?.subscription;
    if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.keys?.p256dh || !subscription.keys?.auth) {
      return res.status(400).json({ success: false, message: 'Valid push subscription object is required.' });
    }
    const id = pushService.subscriptionId(subscription.endpoint);
    const role = isAdminUser(req.user) ? 'admin' : String(req.user.role || 'client').toLowerCase();
    await dbHelper.pushSubscriptions.save(id, {
      id,
      userId: req.user.id || req.user.email,
      email: String(req.user.email || '').toLowerCase(),
      role,
      subscription: {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime || null,
        keys: {
          p256dh: String(subscription.keys.p256dh),
          auth: String(subscription.keys.auth),
        },
      },
      userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, message: 'Real push notifications enabled for this device.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not save push subscription.' });
  }
});

// Unsubscribe current device
router.post('/push/unsubscribe', authenticate, csrfCheck, async (req, res) => {
  try {
    const endpoint = String(req.body?.endpoint || '');
    if (!endpoint) {
      return res.status(400).json({ success: false, message: 'Subscription endpoint is required.' });
    }
    await dbHelper.pushSubscriptions.delete(pushService.subscriptionId(endpoint));
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ success: false, message: 'Could not remove push subscription.' });
  }
});

// Send a quick test push notification to the caller's devices
router.post('/push/test', authenticate, csrfCheck, async (req, res) => {
  const target = req.user.email || req.user.id;
  const sent = await pushService.sendPushToUser(target, {
    title: 'Zentrio Notifications Active',
    body: 'Real mobile & desktop alerts are now enabled on this device.',
    tag: 'zentrio-test',
    url: '/admin/',
  });
  return res.json({ success: true, sent });
});

// Get persistent notifications for current authenticated user (also runs deadline check)
router.get('/', authenticate, async (req, res) => {
  try {
    await scanDeadlineNotifications();
    const all = await dbHelper.notifications.find();
    const userNotifs = all
      .filter((n) => notifBelongsToUser(n, req.user))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 100);

    return res.json({ success: true, notifications: userNotifs });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Mark a single notification as read
router.put('/:id/read', authenticate, csrfCheck, async (req, res) => {
  try {
    const all = await dbHelper.notifications.find();
    const target = all.find((n) => n.id === req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    if (!notifBelongsToUser(target, req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    const updated = { ...target, read: true };
    await dbHelper.notifications.save(target.id, updated);
    return res.json({ success: true, notification: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Mark all user notifications as read
router.put('/read-all', authenticate, csrfCheck, async (req, res) => {
  try {
    const all = await dbHelper.notifications.find();
    const targets = all.filter((n) => notifBelongsToUser(n, req.user) && !n.read);
    await Promise.all(targets.map((n) => dbHelper.notifications.save(n.id, { ...n, read: true })));
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
