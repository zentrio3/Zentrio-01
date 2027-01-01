const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { dbHelper, auth } = require('../../database/db');
const emailService = require('../../services/emailService');
const {
  timingSafeEqualStrings,
  validateEmail,
  getPasswordPolicyError,
  csrfCheck,
  getAllowedOrigins,
  writeAuditLog
} = require('../../middleware/security');
const { resetLimiter } = require('../../services/authService');

const router = express.Router();

// 4. Forgot Password
router.post('/forgot-password', resetLimiter, csrfCheck, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await dbHelper.users.findOne('email', cleanEmail);
    if (!user) {
      return res.status(200).json({
        success: true,
        message: 'If an account exists for that email address, a password reset link has been dispatched.'
      });
    }
    const username = user.username || user.name || cleanEmail.split('@')[0];

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await dbHelper.resets.save(cleanEmail, { tokenHash, expiresAt: expiresAt.toISOString() });

    const allowedOrigins = getAllowedOrigins(req);
    const candidateBase = process.env.APP_URL || `${req.protocol || 'http'}://${req.get('host')}`;
    let baseUrl = process.env.APP_URL || 'http://localhost:3000';
    try {
      const origin = new URL(candidateBase).origin.toLowerCase();
      if (allowedOrigins.has(origin)) baseUrl = origin;
    } catch {}
    const resetUrl = `${baseUrl}/portal/reset-password?token=${token}&email=${encodeURIComponent(cleanEmail)}`;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`🔑 [DEV RESET] Reset URL generated for ${cleanEmail}: ${resetUrl}`);
    }
    let sentEmail = true;
    try {
      const result = await emailService.sendPasswordResetEmail(cleanEmail, username, resetUrl);
      if (!result.success) {
        console.warn(`⚠️ [Forgot Password] Email delivery failed for ${cleanEmail}: ${result.error}`);
        sentEmail = false;
      }
    } catch (e) {
      console.warn(`⚠️ [Forgot Password] Email delivery failed: ${e.message}`);
      sentEmail = false;
    }
    await writeAuditLog(user.id || user.email, cleanEmail, 'PASSWORD_RESET_DISPATCHED', `Sent password reset token link via ${sentEmail ? 'email' : 'console fallback'}`, req);

    return res.status(200).json({
      success: true,
      message: 'If an account exists for that email address, a password reset link has been dispatched.',
      resetUrl: process.env.NODE_ENV === 'production' ? undefined : resetUrl
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ success: false, message: 'Server error processing password request' });
  }
});

// 5. Reset Password
router.post('/reset-password', resetLimiter, csrfCheck, async (req, res) => {
  try {
    const { email, token, password } = req.body;
    if (!email || !token || !password) {
      return res.status(400).json({ success: false, message: 'Email, token, and new password are required' });
    }

    const policyErr = getPasswordPolicyError(password);
    if (policyErr) {
      return res.status(400).json({ success: false, message: policyErr });
    }

    const cleanEmail = email.trim().toLowerCase();
    const resetRecord = await dbHelper.resets.findOne(cleanEmail);
    if (!resetRecord) {
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset request' });
    }

    if (new Date() > new Date(resetRecord.expiresAt)) {
      await dbHelper.resets.delete(cleanEmail);
      return res.status(400).json({ success: false, message: 'Password reset link has expired (15 minutes limit)' });
    }

    const inputHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    if (!timingSafeEqualStrings(inputHash, String(resetRecord.tokenHash || ''))) {
      return res.status(400).json({ success: false, message: 'Invalid or incorrect security token' });
    }

    const user = await dbHelper.users.findOne('email', cleanEmail);
    if (!user) {
      await dbHelper.resets.delete(cleanEmail);
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset request' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    if (auth) {
      try {
        const fbUser = await auth.getUserByEmail(cleanEmail);
        await auth.updateUser(fbUser.uid, { password });
        console.log(`🔥 Updated password in Firebase Auth for: ${cleanEmail}`);
      } catch (fbErr) {
        console.warn('Failed to update password in Firebase Auth:', fbErr.message);
      }
    }

    user.password = hashedPassword;
    user.sessionsRevokedBefore = Date.now();
    user.activeSessions = [];
    await dbHelper.users.save(user.id || cleanEmail, user);

    await dbHelper.resets.delete(cleanEmail);
    await writeAuditLog(user.id || cleanEmail, cleanEmail, 'PASSWORD_RESET_COMPLETED', 'Password reset successfully using token validation; prior sessions revoked', req);

    return res.status(200).json({ success: true, message: 'Password reset successfully. You can now log in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ success: false, message: 'Server error resetting password' });
  }
});

module.exports = router;
