const express = require('express');
const bcrypt = require('bcryptjs');
const { dbHelper } = require('../../database/db');
const emailService = require('../../services/emailService');
const { validateEmail, csrfCheck, writeAuditLog } = require('../../middleware/security');
const { signupLimiter } = require('../../services/authService');

const router = express.Router();

// 1. Signup Request (Generates & Sends OTP)
router.post('/register-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { username, email } = req.body;
    if (!username || !email) {
      return res.status(400).json({ success: false, message: 'Name and email are required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Invalid email format' });
    }

    const existingUser = await dbHelper.users.findOne('email', email);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email already registered' });
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const salt = await bcrypt.genSalt(10);
    const otpHash = await bcrypt.hash(otpCode, salt);
    const now = Date.now();

    await dbHelper.otps.save(email, {
      otpHash,
      expiresAt: new Date(now + 10 * 60 * 1000).toISOString(),
      cooldownUntil: new Date(now + 60 * 1000).toISOString(),
      attempts: 0,
      signupData: { username },
      verified: false
    });

    let sentEmail = true;
    console.log(`📧 [OTP] Sending verification code to: ${email}`);
    try {
      const result = await emailService.sendVerificationOTPEmail(email, username, otpCode);
      if (!result.success) {
        console.warn(`⚠️ [OTP] Email delivery failed for ${email}: ${result.error}`);
        sentEmail = false;
      } else if (result.redirected) {
        console.log(`⚠️  [OTP] Resend sandbox: OTP email redirected to admin. Original target: ${email}`);
      }
    } catch (emailErr) {
      console.warn(`⚠️ [OTP] Resend email delivery failed for ${email}: ${emailErr.message}`);
      sentEmail = false;
    }
    await writeAuditLog(null, email, 'OTP_CODE_DISPATCHED', `OTP generated and ${sentEmail ? 'dispatched via SMTP' : 'failed to send (see server logs)'}`, req);

    if (process.env.NODE_ENV !== 'production') {
      console.log(`🔑 [DEV OTP] ${email} → Code: ${otpCode}`);
    }

    return res.status(200).json({
      success: true,
      email,
      message: sentEmail
        ? `Verification code sent to ${email}. Check your inbox.`
        : 'Verification code generated. Check server terminal for the code.'
    });
  } catch (error) {
    console.error('Register OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error sending verification code' });
  }
});

// 2. Verify OTP
router.post('/verify-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP code are required' });
    }

    const otpRecord = await dbHelper.otps.findOne(email);
    if (!otpRecord) {
      return res.status(400).json({ success: false, message: 'No verification request active for this email' });
    }

    if (new Date() > new Date(otpRecord.expiresAt)) {
      await dbHelper.otps.delete(email);
      return res.status(400).json({ success: false, message: 'Verification code has expired. Please request a new one.' });
    }

    if (otpRecord.attempts >= 5) {
      await dbHelper.otps.delete(email);
      return res.status(400).json({ success: false, message: 'Too many incorrect attempts. Please sign up again.' });
    }

    const isMatch = await bcrypt.compare(otp, otpRecord.otpHash);
    if (!isMatch) {
      otpRecord.attempts += 1;
      await dbHelper.otps.save(email, otpRecord);
      return res.status(400).json({ success: false, message: 'Incorrect verification code' });
    }

    otpRecord.verified = true;
    await dbHelper.otps.save(email, otpRecord);

    return res.status(200).json({ success: true, message: 'Email verified successfully' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error verifying code' });
  }
});

// 3. Resend OTP
router.post('/resend-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required' });
    }

    const otpRecord = await dbHelper.otps.findOne(email);
    if (!otpRecord) {
      return res.status(400).json({ success: false, message: 'No registration session active. Please sign up first.' });
    }

    const now = new Date();
    const cooldownUntil = new Date(otpRecord.cooldownUntil);
    if (now < cooldownUntil) {
      const waitSecs = Math.ceil((cooldownUntil.getTime() - now.getTime()) / 1000);
      return res.status(429).json({ success: false, message: `Please wait ${waitSecs} seconds before requesting another code.` });
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const salt = await bcrypt.genSalt(10);
    otpRecord.otpHash = await bcrypt.hash(otpCode, salt);
    otpRecord.expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    otpRecord.cooldownUntil = new Date(Date.now() + 60 * 1000).toISOString();
    otpRecord.attempts = 0;
    await dbHelper.otps.save(email, otpRecord);

    let sentEmail = true;
    console.log(`📧 [OTP RESEND] Resending verification code to: ${email}`);
    try {
      const result = await emailService.sendVerificationOTPEmail(email, otpRecord.signupData.username, otpCode);
      if (!result.success) {
        console.warn(`⚠️ [OTP RESEND] Resend email delivery failed for ${email}: ${result.error}`);
        sentEmail = false;
      } else if (result.redirected) {
        console.log(`⚠️  [OTP RESEND] Resend sandbox: OTP email redirected to admin. Original target: ${email}`);
      }
    } catch (emailErr) {
      console.warn(`⚠️ [OTP RESEND] Resend email delivery failed for ${email}: ${emailErr.message}`);
      sentEmail = false;
    }
    await writeAuditLog(null, email, 'OTP_CODE_RESENT', `OTP resent and ${sentEmail ? 'dispatched via SMTP' : 'failed to send (see server logs)'}`, req);

    if (process.env.NODE_ENV !== 'production') {
      console.log(`🔑 [DEV OTP RESEND] ${email} → Code: ${otpCode}`);
    }

    return res.status(200).json({
      success: true,
      email,
      message: sentEmail
        ? `New verification code sent to ${email}. Check your inbox.`
        : 'New code generated. Check server terminal for the code.'
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error resending code' });
  }
});

// 3.5. Register Mobile OTP
router.post('/register-mobile-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { mobile } = req.body;
    if (!mobile) {
      return res.status(400).json({ success: false, message: 'Mobile number is required' });
    }

    const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
    const salt = await bcrypt.genSalt(10);
    const otpHash = await bcrypt.hash(otpCode, salt);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    global.mockMobileOtps = global.mockMobileOtps || {};
    global.mockMobileOtps[mobile] = { expiresAt: expiresAt.toISOString(), otpHash, attempts: 0 };

    if (process.env.NODE_ENV !== 'production') {
      console.log(`📱 [DEV MOBILE OTP] Verification code for ${mobile}: ${otpCode}`);
    }

    return res.status(200).json({
      success: true,
      message: 'Mobile verification code generated.',
      otp: process.env.NODE_ENV === 'production' ? undefined : otpCode
    });
  } catch (error) {
    console.error('Register mobile OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error sending mobile OTP' });
  }
});

// 3.6. Verify Mobile OTP
router.post('/verify-mobile-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { mobile, otp } = req.body;
    if (!mobile || !otp) {
      return res.status(400).json({ success: false, message: 'Mobile number and OTP code are required' });
    }

    let verified = false;
    const record = global.mockMobileOtps ? global.mockMobileOtps[mobile] : null;
    if (record) {
      if (new Date(record.expiresAt) <= new Date() || (record.attempts || 0) >= 5) {
        delete global.mockMobileOtps[mobile];
      } else if (await bcrypt.compare(String(otp), record.otpHash)) {
        verified = true;
        delete global.mockMobileOtps[mobile];
      } else {
        record.attempts = (record.attempts || 0) + 1;
      }
    }

    if (verified) {
      return res.status(200).json({ success: true, message: 'Mobile number verified successfully!' });
    }
    return res.status(400).json({ success: false, message: 'Invalid or expired mobile verification code' });
  } catch (error) {
    console.error('Verify mobile OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error verifying mobile OTP' });
  }
});

module.exports = router;
