const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');
const { OAuth2Client } = require('google-auth-library');
const { dbHelper, auth } = require('../database/db');
const emailService = require('../services/emailService');
const {
  JWT_SECRET,
  timingSafeEqualStrings,
  rateLimiter,
  validateEmail,
  validatePhone,
  validatePassword,
  getPasswordPolicyError,
  csrfInit,
  csrfCheck,
  getAuthCookieOptions,
  getAuthCookieClearOptions,
  getCsrfCookieOptions,
  getAllowedOrigins,
  writeAuditLog
} = require('../middleware/security');

const { LEGAL_POLICIES, evaluateUserConsentStatus } = require('../config/legalPolicies');
const { sanitizeUserResponse } = require('../utils/userProfile');

const TERMS_VERSION = LEGAL_POLICIES.terms.currentVersion;
const PRIVACY_VERSION = LEGAL_POLICIES.privacy.currentVersion;
const PENDING_REGISTRATION_TTL_MS = 15 * 60 * 1000;
const PENDING_REG_COOKIE = 'pending_reg_token';

// Verified Google / Firebase emails mapped directly to Admin accounts (hierarchy W1–W4)
const ADMIN_GOOGLE_ALLOWLIST = {
  'syedrashid272005@gmail.com': {
    id: 'syedrashid_W1',
    username: 'Syed Rashid S',
    workerDesignation: 'W1',
    role: 'admin'
  },
  'pushparajforyou6@gmail.com': {
    id: 'pushparaj_W2',
    username: 'Pushparaj B',
    workerDesignation: 'W2',
    role: 'admin'
  },
  'gxwr143@gmail.com': {
    id: 'gowrisankar_W3',
    username: 'Gowri Sankar V S',
    workerDesignation: 'W3',
    role: 'admin'
  },
  'rishigeshkrishnasamy412@gmail.com': {
    id: 'rishigesh_W4',
    username: 'Rishigesh K',
    workerDesignation: 'W4',
    role: 'admin'
  }
};

const signInAllowlistedGoogleAdmin = async ({ cleanEmail, sub, displayName, firstName, lastName, picture, req, res, source }) => {
  const spec = ADMIN_GOOGLE_ALLOWLIST[cleanEmail];
  if (!spec) return null;

  const nowIso = new Date().toISOString();
  const existingById = await dbHelper.users.findById(spec.id);
  const existingByEmail = existingById || (await dbHelper.users.findOne('email', cleanEmail));

  if (existingByEmail && String(existingByEmail.status || 'active').toLowerCase() === 'inactive') {
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_INACTIVE',
      message: 'This administrator account is currently inactive.'
    });
  }

  const adminUser = {
    ...(existingByEmail || {}),
    id: spec.id,
    username: existingByEmail?.username || spec.username || displayName,
    name: existingByEmail?.name || spec.username || displayName,
    firstName: existingByEmail?.firstName || firstName || spec.username.split(/\s+/)[0] || '',
    lastName: existingByEmail?.lastName || lastName || spec.username.split(/\s+/).slice(1).join(' ') || '',
    email: cleanEmail,
    role: 'admin',
    workerDesignation: spec.workerDesignation,
    status: 'active',
    provider: 'google',
    emailVerified: true,
    registrationCompleted: true,
    googleId: sub || existingByEmail?.googleId || '',
    googleSub: sub || existingByEmail?.googleSub || '',
    uid: sub || existingByEmail?.uid || '',
    photoURL: existingByEmail?.photoURL || picture || '',
    profilePicture: existingByEmail?.profilePicture || picture || '',
    avatar: existingByEmail?.avatar || picture || '',
    createdAt: existingByEmail?.createdAt || nowIso,
    lastLogin: nowIso,
    lastLoginAt: nowIso
  };

  await dbHelper.users.save(adminUser.id, adminUser);
  res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
  await issueJwtSession(res, req, adminUser);
  await writeAuditLog(
    adminUser.id,
    cleanEmail,
    'ADMIN_LOGIN_GOOGLE',
    `Verified ${source} admin sign-in (${spec.workerDesignation})`,
    req
  );

  return res.status(200).json({
    success: true,
    action: 'signed_in',
    requiresRegistration: false,
    isNewUser: false,
    message: 'Admin sign-in successful',
    user: sanitizeUserResponse(adminUser)
  });
};

const getPendingRegCookieOptions = (req) => ({
  ...getAuthCookieOptions(req),
  maxAge: PENDING_REGISTRATION_TTL_MS
});

const hashRegistrationToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');

const recordSessionForUser = async (req, user) => {
  const sid = crypto.randomUUID();
  const ua = String(req.headers['user-agent'] || 'Unknown browser').slice(0, 180);
  const ip = String(req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const nowIso = new Date().toISOString();
  const existingSessions = Array.isArray(user.activeSessions) ? user.activeSessions : [];
  const nextSessions = [
    { sid, userAgent: ua, ip, createdAt: nowIso, lastActiveAt: nowIso },
    ...existingSessions.filter((s) => s && s.sid !== sid)
  ].slice(0, 10);
  user.activeSessions = nextSessions;
  user.lastLogin = nowIso;
  user.lastLoginAt = nowIso;
  try {
    await dbHelper.users.save(user.id || user.email, user);
  } catch (e) {}
  return sid;
};

const isSessionRevoked = (user, decoded) => {
  if (!user || !decoded) return true;
  if (decoded.sid && Array.isArray(user.revokedSessionIds) && user.revokedSessionIds.includes(decoded.sid)) {
    return true;
  }
  if (user.sessionsRevokedBefore && decoded.iat && decoded.iat * 1000 < Number(user.sessionsRevokedBefore)) {
    return true;
  }
  return false;
};

const validateExplicitConsent = (body) => {
  if (body?.termsAccepted !== true) {
    return { field: 'termsAccepted', message: 'You must agree to the Terms & Conditions to continue.' };
  }
  if (body?.privacyAcknowledged !== true) {
    return { field: 'privacyAcknowledged', message: 'You must acknowledge that you have read the Privacy Policy to continue.' };
  }
  return null;
};

const resolvePresentedVersions = (body = {}) => {
  const knownTerms = new Set(LEGAL_POLICIES.terms.history.map((h) => h.version).concat(TERMS_VERSION));
  const knownPrivacy = new Set(LEGAL_POLICIES.privacy.history.map((h) => h.version).concat(PRIVACY_VERSION));
  const reqTerms = typeof body.termsVersion === 'string' && knownTerms.has(body.termsVersion.trim())
    ? body.termsVersion.trim()
    : TERMS_VERSION;
  const reqPrivacy = typeof body.privacyVersion === 'string' && knownPrivacy.has(body.privacyVersion.trim())
    ? body.privacyVersion.trim()
    : PRIVACY_VERSION;
  return { termsVersion: reqTerms, privacyVersion: reqPrivacy };
};

const recordUserConsents = async (userId, email, registrationMethod, presentedVersions = {}) => {
  const nowIso = new Date().toISOString();
  const termsVersion = presentedVersions.termsVersion || TERMS_VERSION;
  const privacyVersion = presentedVersions.privacyVersion || PRIVACY_VERSION;

  const legalAcceptance = {
    termsAccepted: true,
    privacyAcknowledged: true,
    termsVersion,
    privacyVersion,
    acceptedAt: nowIso,
    registrationMethod
  };

  const termsConsent = {
    accepted: true,
    timestamp: nowIso,
    version: termsVersion
  };
  const privacyAcknowledgement = {
    acknowledged: true,
    timestamp: nowIso,
    version: privacyVersion
  };

  await dbHelper.consents.save({
    userId,
    email,
    consentType: 'terms_and_conditions',
    accepted: true,
    timestamp: nowIso,
    version: termsVersion,
    provider: registrationMethod,
    registrationMethod
  });

  await dbHelper.consents.save({
    userId,
    email,
    consentType: 'privacy_policy',
    accepted: true,
    timestamp: nowIso,
    version: privacyVersion,
    provider: registrationMethod,
    registrationMethod
  });

  return { legalAcceptance, termsConsent, privacyAcknowledgement };
};

const issueJwtSession = async (res, req, user) => {
  const sid = await recordSessionForUser(req, user);
  const token = jwt.sign(
    {
      userId: user.id || user.email,
      username: user.username || user.name,
      email: user.email,
      role: user.role || 'client',
      sid
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  res.cookie('token', token, getAuthCookieOptions(req));
  return token;
};

const dispatchRegistrationNotifications = async ({ name, email, mobile, companyName, providerLabel }) => {
  try {
    await emailService.sendWelcomeEmail(email, name, { mobile, clientId: companyName || email });
  } catch (e) {
    console.warn('Welcome email failed to send:', e.message);
  }

  const regTime = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'medium' });
  const adminNotifHtml = `
    <h1 class="body-title" style="color: #6366f1;">New Client Registration Alert</h1>
    <p class="body-text">An enterprise client workspace has been registered and verified successfully (${providerLabel}):</p>
    <div class="badge-box">
      <div style="margin-bottom:8px;"><span class="badge-label">Client Name:</span> <span style="color:#FFF;">${name}</span></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Work Email:</span> <a href="mailto:${email}" style="color:#6366F1;">${email}</a></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Phone:</span> <span style="color:#FFF;">${mobile || 'N/A'}</span></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Organization:</span> <span style="color:#FFF;">${companyName || 'Individual'}</span></div>
      <div><span class="badge-label">Registration Time:</span> <span style="color:#FFF;">${regTime} (IST)</span></div>
    </div>
  `;
  try {
    await emailService.sendAdminNotification('New Client Registration', `A new client registered (${providerLabel}): ${name} (${email})`, adminNotifHtml);
  } catch (e) {
    console.warn('Admin notification failed to send:', e.message);
  }
};

// JWT_SECRET is imported from ../middleware/security

const normalizeEnvValue = (val) =>
  typeof val === 'string' ? val.trim().replace(/^["']|["']$/g, '').trim() : '';

const maskClientId = (id) => {
  if (!id) return 'UNSET';
  if (id.length <= 16) return '***';
  return `${id.slice(0, 6)}...${id.slice(-16)}`;
};

const getGoogleClientId = () => {
  const serverClientId = normalizeEnvValue(process.env.GOOGLE_CLIENT_ID);
  const viteClientId = normalizeEnvValue(process.env.VITE_GOOGLE_CLIENT_ID);

  if (serverClientId && viteClientId && serverClientId !== viteClientId) {
    console.warn(
      `⚠️ [GoogleAuth Config Warning] GOOGLE_CLIENT_ID (${maskClientId(serverClientId)}) does not match VITE_GOOGLE_CLIENT_ID (${maskClientId(viteClientId)}). Using GOOGLE_CLIENT_ID.`
    );
  }

  return serverClientId || viteClientId;
};

const getGoogleOAuthClient = () => {
  const clientId = getGoogleClientId();
  if (!clientId) return null;
  return new OAuth2Client(clientId);
};

// Decode unverified JWT header/payload ONLY for safe diagnostic logging on verification failure
const decodeJwtClaimsForDiagnostics = (token) => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return {
      kid: header?.kid || null,
      alg: header?.alg || null,
      iss: claims?.iss || null,
      aud: claims?.aud || null,
      iat: typeof claims?.iat === 'number' ? claims.iat : null,
      exp: typeof claims?.exp === 'number' ? claims.exp : null,
      emailVerified: typeof claims?.email_verified === 'boolean' ? claims.email_verified : null
    };
  } catch {
    return null;
  }
};

const diagnoseGoogleVerifyError = (verifyErr, idToken, expectedClientId) => {
  const rawMsg = String(verifyErr?.message || 'Unknown verification error');
  const claims = decodeJwtClaimsForDiagnostics(idToken);
  const nowSec = Math.floor(Date.now() / 1000);
  const serverUtc = new Date().toISOString();

  if (/Wrong number of segments|Can't parse token/i.test(rawMsg)) {
    return {
      status: 400,
      code: 'INVALID_TOKEN_FORMAT',
      userMessage: 'Malformed Google ID token. Please try signing in again.',
      logDetail: 'Token is not a valid 3-segment JWT.'
    };
  }

  if (/Failed to retrieve verification certificates|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|network/i.test(rawMsg)) {
    return {
      status: 503,
      code: 'CERT_FETCH_FAILED',
      userMessage: 'Unable to reach Google verification servers right now. Please try again.',
      logDetail: `Certificate fetch error (${verifyErr?.code || 'NETWORK_ERROR'}): ${rawMsg.split('\n')[0]}`
    };
  }

  if (/Wrong recipient|audience/i.test(rawMsg)) {
    return {
      status: 401,
      code: 'AUDIENCE_MISMATCH',
      userMessage: 'Google Client ID mismatch between frontend and backend configuration.',
      logDetail: `Expected aud=${maskClientId(expectedClientId)}, received aud=${maskClientId(String(claims?.aud || ''))}`
    };
  }

  if (/Token used too late|Expiration time too far in future/i.test(rawMsg)) {
    const expIso = claims?.exp ? new Date(claims.exp * 1000).toISOString() : 'unknown';
    return {
      status: 401,
      code: 'TOKEN_EXPIRED',
      userMessage: 'Google ID token has expired or server clock is ahead of Google time. Please check system time and try again.',
      logDetail: `Server UTC=${serverUtc} (${nowSec}), token exp UTC=${expIso} (${claims?.exp || 'unknown'})`
    };
  }

  if (/Token used too early/i.test(rawMsg)) {
    const iatIso = claims?.iat ? new Date(claims.iat * 1000).toISOString() : 'unknown';
    return {
      status: 401,
      code: 'TOKEN_NOT_YET_VALID',
      userMessage: 'Google ID token is not active yet due to system clock skew. Please check system time and try again.',
      logDetail: `Server UTC=${serverUtc} (${nowSec}), token iat UTC=${iatIso} (${claims?.iat || 'unknown'})`
    };
  }

  if (/Invalid issuer/i.test(rawMsg)) {
    return {
      status: 401,
      code: 'INVALID_ISSUER',
      userMessage: 'Invalid Google token issuer.',
      logDetail: `Received iss=${String(claims?.iss || 'unknown')}`
    };
  }

  if (/Invalid token signature|No pem found/i.test(rawMsg)) {
    return {
      status: 401,
      code: 'INVALID_SIGNATURE',
      userMessage: 'Google ID token signature could not be verified.',
      logDetail: `Signature/PEM check failed (kid=${claims?.kid || 'unknown'}, alg=${claims?.alg || 'unknown'})`
    };
  }

  // Strip any JWT-like substrings before logging fallback error
  const sanitized = rawMsg.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]');
  return {
    status: 401,
    code: 'VERIFICATION_FAILED',
    userMessage: 'Google ID token verification failed. Please try signing in again.',
    logDetail: sanitized.slice(0, 200)
  };
};

// Rate Limiters
const signupLimiter = rateLimiter({ prefix: 'signup', windowMs: 5 * 60 * 1000, max: 15, message: 'Too many signup attempts. Please wait 5 minutes.' });
const loginLimiter = rateLimiter({ prefix: 'login', windowMs: 10 * 60 * 1000, max: 20, message: 'Too many login attempts. Please wait 10 minutes.' });
const resetLimiter = rateLimiter({ prefix: 'reset', windowMs: 15 * 60 * 1000, max: 15, message: 'Too many reset attempts. Please wait 15 minutes.' });

// Verify Firebase email/password credentials via API
const verifyFirebaseCredentials = async (email, password) => {
  const apiKey = process.env.FIREBASE_API_KEY;
  if (!apiKey) {
    console.warn('FIREBASE_API_KEY is not set. Falling back to local password verification.');
    return null;
  }
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
    const response = await axios.post(url, {
      email,
      password,
      returnSecureToken: true
    });
    return response.data;
  } catch (err) {
    const message = err.response && err.response.data && err.response.data.error 
      ? err.response.data.error.message 
      : err.message;
    throw new Error(message);
  }
};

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

    // Check if user already exists
    const existingUser = await dbHelper.users.findOne('email', email);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email already registered' });
    }

    // Generate 6-digit OTP code
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const salt = await bcrypt.genSalt(10);
    const otpHash = await bcrypt.hash(otpCode, salt);

    const now = Date.now();
    const expiresAt = new Date(now + 10 * 60 * 1000); // 10 minutes expiration
    const cooldownUntil = new Date(now + 60 * 1000); // 60 seconds cooldown

    const signupData = { username };

    // Store OTP in database
    await dbHelper.otps.save(email, {
      otpHash,
      expiresAt: expiresAt.toISOString(),
      cooldownUntil: cooldownUntil.toISOString(),
      attempts: 0,
      signupData,
      verified: false
    });

    // Send OTP via email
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
        : `Verification code generated. Check server terminal for the code.`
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

    const now = new Date();
    const expiresAt = new Date(otpRecord.expiresAt);

    if (now > expiresAt) {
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

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully'
    });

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
    const otpHash = await bcrypt.hash(otpCode, salt);

    const nextExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const nextCooldownUntil = new Date(Date.now() + 60 * 1000);

    otpRecord.otpHash = otpHash;
    otpRecord.expiresAt = nextExpiresAt.toISOString();
    otpRecord.cooldownUntil = nextCooldownUntil.toISOString();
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
        : `New code generated. Check server terminal for the code.`
    });

  } catch (error) {
    console.error('Resend OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error resending code' });
  }
});

// 3.5. Register Mobile OTP (Database backed number verification)
router.post('/register-mobile-otp', signupLimiter, csrfCheck, async (req, res) => {
  try {
    const { mobile } = req.body;
    if (!mobile) {
      return res.status(400).json({ success: false, message: 'Mobile number is required' });
    }

    const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
    const salt = await bcrypt.genSalt(10);
    const otpHash = await bcrypt.hash(otpCode, salt);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store hashed OTP with attempt counter (never store plaintext OTP)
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
    } else {
      return res.status(400).json({ success: false, message: 'Invalid or expired mobile verification code' });
    }
  } catch (error) {
    console.error('Verify mobile OTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error verifying mobile OTP' });
  }
});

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
      // Return generic success response to prevent account enumeration
      return res.status(200).json({
        success: true,
        message: 'If an account exists for that email address, a password reset link has been dispatched.'
      });
    }
    const username = user.username || user.name || cleanEmail.split('@')[0];

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

    await dbHelper.resets.save(cleanEmail, {
      tokenHash,
      expiresAt: expiresAt.toISOString()
    });

    const allowedOrigins = getAllowedOrigins(req);
    const candidateBase = process.env.APP_URL || `${req.protocol || 'http'}://${req.get('host')}`;
    let baseUrl = process.env.APP_URL || 'http://localhost:3000';
    try {
      const origin = new URL(candidateBase).origin.toLowerCase();
      if (allowedOrigins.has(origin)) {
        baseUrl = origin;
      }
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

    const now = new Date();
    const expiresAt = new Date(resetRecord.expiresAt);

    if (now > expiresAt) {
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

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. You can now log in.'
    });

  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ success: false, message: 'Server error resetting password' });
  }
});

// Manual Registration (POST /api/auth/register & backwards-compatible /api/auth/signup)
const handleManualRegister = async (req, res, { requireOtp = false } = {}) => {
  try {
    const body = req.body || {};
    const combinedName = `${String(body.firstName || '').trim()} ${String(body.lastName || '').trim()}`.trim();
    const cleanName = String(body.fullName || body.name || combinedName || '').trim();
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const cleanPhone = String(body.phoneNumber || body.phone || body.mobile || '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : undefined;
    const rawAccountType = String(body.accountType || 'individual').trim().toLowerCase();
    const accountType = rawAccountType === 'organization' ? 'organization' : 'individual';
    const organization = String(body.organization || body.companyName || body.clientId || '').trim();
    const photoURL = String(body.profilePicture || body.photoURL || '').trim();
    const finalCountry = String(body.country || 'India').trim() || 'India';
    const finalState = String(body.state || finalCountry).trim() || finalCountry;

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ success: false, field: 'name', message: 'Full name is required (at least 2 characters).' });
    }
    if (!cleanEmail || !validateEmail(cleanEmail)) {
      return res.status(400).json({ success: false, field: 'email', message: 'Please provide a valid email address.' });
    }
    if (!cleanPhone || !validatePhone(cleanPhone)) {
      return res.status(400).json({ success: false, field: 'mobile', message: 'Please provide a valid phone number (7–15 digits).' });
    }

    const passwordErr = getPasswordPolicyError(password);
    if (passwordErr) {
      return res.status(400).json({ success: false, field: 'password', message: passwordErr });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, field: 'confirmPassword', message: 'Passwords do not match.' });
    }

    if (accountType === 'organization' && !organization) {
      return res.status(400).json({ success: false, field: 'organization', message: 'Company or organization name is required for organization accounts.' });
    }

    const consentErr = validateExplicitConsent(body);
    if (consentErr) {
      return res.status(400).json({ success: false, field: consentErr.field, message: consentErr.message });
    }

    if (photoURL) {
      try {
        const parsedPhoto = new URL(photoURL);
        if (!['http:', 'https:'].includes(parsedPhoto.protocol)) {
          return res.status(400).json({ success: false, field: 'photoURL', message: 'Profile picture must be a valid http(s) URL.' });
        }
      } catch {
        return res.status(400).json({ success: false, field: 'photoURL', message: 'Profile picture must be a valid URL.' });
      }
    }

    if (requireOtp) {
      const otpRecord = await dbHelper.otps.findOne(cleanEmail);
      if (!otpRecord || !otpRecord.verified) {
        return res.status(400).json({ success: false, field: 'email', message: 'Email address must be verified via OTP first.' });
      }
    }

    const existingUser = await dbHelper.users.findOne('email', cleanEmail);
    if (existingUser) {
      return res.status(409).json({ success: false, field: 'email', message: 'An account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    if (auth) {
      try {
        await auth.createUser({
          email: cleanEmail,
          password,
          displayName: cleanName
        });
      } catch (fbErr) {
        console.warn('Firebase Auth signup warning:', fbErr.message);
      }
    }

    const nowIso = new Date().toISOString();
    const presentedVersions = resolvePresentedVersions(body);
    const { legalAcceptance, termsConsent, privacyAcknowledgement } = await recordUserConsents(
      cleanEmail,
      cleanEmail,
      'manual',
      presentedVersions
    );

    const newUser = {
      id: cleanEmail,
      username: cleanName,
      name: cleanName,
      firstName: cleanName.split(/\s+/)[0] || cleanName,
      lastName: cleanName.split(/\s+/).slice(1).join(' ') || '',
      email: cleanEmail,
      password: hashedPassword,
      provider: 'local',
      registrationCompleted: true,
      photoURL,
      profilePicture: photoURL,
      accountType,
      companyName: organization || (accountType === 'organization' ? `${cleanName} Organization` : ''),
      organization: organization || '',
      clientId: organization || cleanEmail,
      mobile: cleanPhone,
      phoneNumber: cleanPhone,
      state: finalState,
      country: finalCountry,
      role: 'client',
      legalAcceptance,
      legalAcceptanceHistory: [legalAcceptance],
      termsConsent,
      privacyAcknowledgement,
      createdAt: nowIso,
      lastLogin: nowIso,
      lastLoginAt: nowIso
    };

    await dbHelper.users.save(cleanEmail, newUser);
    if (requireOtp) {
      await dbHelper.otps.delete(cleanEmail);
    }

    await issueJwtSession(res, req, newUser);

    await dispatchRegistrationNotifications({
      name: cleanName,
      email: cleanEmail,
      mobile: cleanPhone,
      companyName: newUser.companyName,
      providerLabel: 'Email & Password'
    });

    await writeAuditLog(cleanEmail, cleanEmail, 'CLIENT_REGISTRATION_VERIFIED', 'Completed manual registration with explicit consent', req);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      user: sanitizeUserResponse(newUser)
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ success: false, message: 'Server error completing registration' });
  }
};

router.post('/register', signupLimiter, csrfCheck, (req, res) =>
  handleManualRegister(req, res, { requireOtp: false })
);

router.post('/signup', signupLimiter, csrfCheck, (req, res) => {
  const body = req.body || {};
  if (body.termsAccepted === undefined && body.privacyAcknowledged === undefined && body.agreeTerms === true) {
    req.body.termsAccepted = true;
    req.body.privacyAcknowledged = true;
  }
  return handleManualRegister(req, res, { requireOtp: false });
});

// Login
router.post('/login', loginLimiter, csrfCheck, async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    const queryStr = (email || '').trim().toLowerCase();
    // Hierarchy: W1 Syed, W2 Pushpa, W3 Gowri, W4 Rishi
    const idMap = {
      'admin001': 'admin_owner', 'admin': 'admin_owner', 'admin_owner': 'admin_owner',
      'w1': 'syedrashid_w1', 'syedrashid_w1': 'syedrashid_w1',
      'w2': 'pushparaj_w2', 'pushparaj_w2': 'pushparaj_w2',
      'w3': 'gowrisankar_w3', 'gowrisankar_w3': 'gowrisankar_w3',
      'w4': 'rishigesh_w4', 'rishigesh_w4': 'rishigesh_w4'
    };
    const targetId = (idMap[queryStr] || queryStr).toLowerCase();

    const allUsers = await dbHelper.users.getAll();
    const user = allUsers.find(u => 
      (u.id && u.id.toLowerCase() === targetId) ||
      (u.email && u.email.toLowerCase() === queryStr) ||
      (u.username && u.username.toLowerCase() === queryStr) ||
      (u.workerDesignation && u.workerDesignation.toLowerCase() === queryStr)
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    if (String(user.status || 'active').toLowerCase() === 'inactive') {
      return res.status(403).json({ success: false, message: 'This employee account is currently inactive. Please contact an administrator.' });
    }

    // Validate account role against requested portal role
    if (role && user.role !== role) {
      return res.status(403).json({ 
        success: false, 
        message: `Access restricted. This page is only for ${role}s, but your account is registered as a ${user.role}.` 
      });
    }

    let isAuthenticated = false;

    if (user.provider === 'google' && !user.password) {
      return res.status(400).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_USE_GOOGLE',
        message: 'This account was created with Google Sign-Up. Please sign in using Google or reset your password.'
      });
    }

    // 1. Check database bcrypt password hash first (supports newly reset passwords)
    if (user.password) {
      const isBcryptMatch = await bcrypt.compare(password, user.password);
      if (isBcryptMatch) {
        isAuthenticated = true;
      }
    }

    // 2. If not matched locally, fallback to Firebase API verification (only if local password isn't set yet)
    if (!isAuthenticated && !user.password && auth && process.env.FIREBASE_API_KEY) {
      try {
        await verifyFirebaseCredentials(user.email || email, password);
        isAuthenticated = true;
        
        // Sync password to local database for future logins
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        user.password = hashedPassword;
        await dbHelper.users.save(user.id || user.email, user);
      } catch (err) {
        console.warn('Firebase login check skipped/failed:', err.message);
      }
    }

    if (!isAuthenticated) {
      return res.status(400).json({ success: false, message: 'Login failed. Invalid email or password.' });
    }

    await issueJwtSession(res, req, user);

    await writeAuditLog(user.id || user.email, email, 'LOGIN_SUCCESS', 'Logged in successfully', req);

    return res.status(200).json({
      success: true,
      message: 'login successfully',
      user: sanitizeUserResponse(user)
    });

  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Google Identity Services (GIS) ID-token verification & sign-in / sign-up
const handleGoogleAuth = async (req, res) => {
  try {
    const rawCredential = typeof req.body?.credential === 'string'
      ? req.body.credential
      : (typeof req.body?.idToken === 'string' ? req.body.idToken : '');
    const idToken = rawCredential.trim();

    if (!idToken) {
      console.warn('⚠️ [GoogleAuth] Rejected request: MISSING_CREDENTIAL');
      return res.status(400).json({
        success: false,
        code: 'MISSING_CREDENTIAL',
        message: 'Google ID token (credential) is required.'
      });
    }

    if (idToken.split('.').length !== 3) {
      console.warn('⚠️ [GoogleAuth] Rejected request: INVALID_TOKEN_FORMAT (expected 3-segment JWT)');
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN_FORMAT',
        message: 'Malformed Google ID token. Please try signing in again.'
      });
    }

    const googleClientId = getGoogleClientId();
    const googleClient = getGoogleOAuthClient();
    if (!googleClientId || !googleClient) {
      console.error('❌ [GoogleAuth] Server misconfiguration: GOOGLE_CLIENT_ID is not set.');
      return res.status(500).json({
        success: false,
        code: 'GOOGLE_AUTH_UNCONFIGURED',
        message: 'Google authentication is not configured on the server.'
      });
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: googleClientId
      });
      payload = ticket.getPayload();
    } catch (verifyErr) {
      const diag = diagnoseGoogleVerifyError(verifyErr, idToken, googleClientId);
      console.warn(`⚠️ [GoogleAuth] Verification failed [${diag.code}]: ${diag.logDetail}`);
      return res.status(diag.status).json({
        success: false,
        code: diag.code,
        message: diag.userMessage
      });
    }

    const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
    const audValid = payload && (Array.isArray(payload.aud)
      ? payload.aud.includes(googleClientId)
      : payload.aud === googleClientId);
    const notExpired = payload && typeof payload.exp === 'number' && payload.exp * 1000 > Date.now();

    if (!payload || !payload.sub || !payload.email) {
      console.warn('⚠️ [GoogleAuth] Rejected token: MISSING_REQUIRED_CLAIMS');
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN_CLAIMS',
        message: 'Google token payload is missing required identity claims.'
      });
    }

    if (!validIssuers.includes(payload.iss)) {
      console.warn(`⚠️ [GoogleAuth] Rejected token: INVALID_ISSUER (iss=${payload.iss})`);
      return res.status(401).json({
        success: false,
        code: 'INVALID_ISSUER',
        message: 'Invalid Google token issuer.'
      });
    }

    if (!audValid) {
      console.warn(`⚠️ [GoogleAuth] Rejected token: AUDIENCE_MISMATCH (expected=${maskClientId(googleClientId)}, got=${maskClientId(String(payload.aud || ''))})`);
      return res.status(401).json({
        success: false,
        code: 'AUDIENCE_MISMATCH',
        message: 'Google Client ID mismatch between frontend and backend configuration.'
      });
    }

    if (!notExpired) {
      console.warn(`⚠️ [GoogleAuth] Rejected token: TOKEN_EXPIRED (serverUTC=${new Date().toISOString()}, expUTC=${new Date(payload.exp * 1000).toISOString()})`);
      return res.status(401).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        message: 'Google ID token has expired. Please sign in again.'
      });
    }

    if (payload.email_verified !== true) {
      console.warn('⚠️ [GoogleAuth] Rejected token: EMAIL_NOT_VERIFIED');
      return res.status(401).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Google account email address is not verified.'
      });
    }

    const mode = req.body?.mode === 'signup' ? 'signup' : (req.body?.mode === 'signin' ? 'signin' : 'auto');

    // Derive user identity exclusively from the verified Google ID token
    const cleanEmail = payload.email.trim().toLowerCase();
    const displayName = (payload.name && payload.name.trim()) || cleanEmail.split('@')[0];
    const firstName = (payload.given_name && payload.given_name.trim()) || displayName.split(/\s+/)[0] || '';
    const lastName = (payload.family_name && payload.family_name.trim()) || displayName.split(/\s+/).slice(1).join(' ') || '';
    const picture = payload.picture || '';
    const googleSub = String(payload.sub).trim();

    // Allowlisted Google emails go straight into Admin Portal (W1–W4) after verified Google ID token check
    if (ADMIN_GOOGLE_ALLOWLIST[cleanEmail]) {
      return signInAllowlistedGoogleAdmin({
        cleanEmail,
        sub: googleSub,
        displayName,
        firstName,
        lastName,
        picture,
        req,
        res,
        source: 'Google ID token'
      });
    }

    if (req.body?.role === 'admin') {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_GOOGLE_NOT_AUTHORIZED',
        message: 'This Google account is not authorized for the Admin Portal.'
      });
    }

    let user = await dbHelper.users.findOne('googleId', googleSub);
    if (!user) {
      user = await dbHelper.users.findOne('googleSub', googleSub);
    }
    const existingByEmail = !user ? await dbHelper.users.findOne('email', cleanEmail) : null;
    const nowIso = new Date().toISOString();

    if (user && (user.role === 'admin' || user.role === 'worker')) {
      return res.status(403).json({
        success: false,
        message: `Access restricted. ${user.role === 'admin' ? 'Administrator' : 'Worker'} accounts must sign in through their dedicated portal with credentials.`
      });
    }

    if (existingByEmail) {
      if (existingByEmail.role === 'admin' || existingByEmail.role === 'worker') {
        return res.status(403).json({
          success: false,
          message: `Access restricted. ${existingByEmail.role === 'admin' ? 'Administrator' : 'Worker'} accounts must sign in through their dedicated portal with credentials.`
        });
      }

      // If the existing record is already a Google account (e.g. missing googleId index) without a local password,
      // treat it as the matched Google user instead of trapping the user in a password-link prompt.
      if (!existingByEmail.password && existingByEmail.provider === 'google') {
        user = existingByEmail;
      } else if (!existingByEmail.password) {
        return res.status(409).json({
          success: false,
          code: 'EXISTING_ACCOUNT_AUTH_METHOD',
          message: 'An account with this email already exists. Please sign in using your existing authentication method.'
        });
      } else {
        // Do not automatically link an email/password account to a Google identity solely by email match
        const rawLinkToken = crypto.randomBytes(32).toString('hex');
        const linkTokenHash = hashRegistrationToken(rawLinkToken);
        const expiresAt = new Date(Date.now() + PENDING_REGISTRATION_TTL_MS).toISOString();

        await dbHelper.pendingRegistrations.save(linkTokenHash, {
          purpose: 'link',
          targetUserId: existingByEmail.id || cleanEmail,
          googleId: googleSub,
          email: cleanEmail,
          name: displayName,
          firstName,
          lastName,
          picture,
          emailVerified: true,
          expiresAt,
          used: false,
          createdAt: nowIso
        });

        await writeAuditLog(existingByEmail.id || cleanEmail, cleanEmail, 'GOOGLE_LINK_VERIFICATION_REQUIRED', 'Existing email/password account requires password verification before linking Google', req);

        return res.status(200).json({
          success: true,
          action: 'link_required',
          requiresLinking: true,
          requiresRegistration: false,
          code: 'ACCOUNT_LINK_REQUIRED',
          message: 'An account with this email already exists. Enter your existing password to securely link Google Sign-In.',
          linkToken: rawLinkToken,
          prefill: {
            firstName,
            lastName,
            name: displayName,
            email: cleanEmail,
            picture,
            emailVerified: true
          }
        });
      }
    }

    if (!user || user.registrationCompleted === false) {
      // Never auto-create or auto-activate a permanent user on Google account selection
      if (mode === 'signin' && !user) {
        await writeAuditLog(null, cleanEmail, 'GOOGLE_SIGNIN_UNKNOWN_ACCOUNT', 'Google sign-in rejected: no existing account', req);
        return res.status(404).json({
          success: false,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'No account found. Please sign up first.'
        });
      }

      // Initiate short-lived, single-use temporary registration process
      const rawRegistrationToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashRegistrationToken(rawRegistrationToken);
      const expiresAt = new Date(Date.now() + PENDING_REGISTRATION_TTL_MS).toISOString();

      await dbHelper.pendingRegistrations.save(tokenHash, {
        purpose: 'signup',
        googleId: googleSub,
        email: cleanEmail,
        name: displayName,
        firstName,
        lastName,
        picture,
        emailVerified: true,
        expiresAt,
        used: false,
        createdAt: nowIso
      });

      res.cookie(PENDING_REG_COOKIE, rawRegistrationToken, getPendingRegCookieOptions(req));
      await writeAuditLog(null, cleanEmail, 'GOOGLE_SIGNUP_INITIATED', 'Verified Google ID token; awaiting registration completion and consent', req);

      return res.status(200).json({
        success: true,
        action: 'complete_registration',
        requiresRegistration: true,
        isNewUser: true,
        message: 'Google account verified. Complete your registration details and accept policies to finish creating your account.',
        registrationToken: rawRegistrationToken,
        expiresInSeconds: Math.floor(PENDING_REGISTRATION_TTL_MS / 1000),
        prefill: {
          firstName,
          lastName,
          name: displayName,
          email: cleanEmail,
          picture,
          emailVerified: true
        }
      });
    }

    // Existing verified Google user: update login metadata and issue session
    user.lastLogin = nowIso;
    user.lastLoginAt = nowIso;
    user.googleId = user.googleId || googleSub;
    user.googleSub = user.googleSub || googleSub;
    user.uid = user.uid || googleSub;
    user.emailVerified = true;
    if (firstName && !user.firstName) user.firstName = firstName;
    if (lastName && !user.lastName) user.lastName = lastName;
    if (displayName && !user.name) user.name = displayName;
    if (displayName && !user.username) user.username = displayName;
    if (picture && !user.photoURL) user.photoURL = picture;
    if (!user.provider) user.provider = 'google';
    if (!user.role) user.role = 'client';
    user.registrationCompleted = true;

    await dbHelper.users.save(user.id || cleanEmail, user);
    await writeAuditLog(user.id || cleanEmail, cleanEmail, 'USER_LOGIN_GOOGLE', 'Logged in via verified Google ID token', req);

    res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
    await issueJwtSession(res, req, user);

    return res.status(200).json({
      success: true,
      action: 'signed_in',
      requiresRegistration: false,
      isNewUser: false,
      message: 'Google sign-in successful',
      user: sanitizeUserResponse(user)
    });
  } catch (error) {
    console.error('Google auth error:', error);
    return res.status(500).json({ success: false, message: 'Server error authenticating with Google' });
  }
};

// Complete Google Sign-Up after collecting required info & explicit consent
const handleGoogleOnboard = async (req, res) => {
  try {
    const body = req.body || {};
    const rawRegistrationToken =
      (typeof body.registrationToken === 'string' && body.registrationToken.trim()) ||
      (req.cookies && typeof req.cookies[PENDING_REG_COOKIE] === 'string' && req.cookies[PENDING_REG_COOKIE].trim()) ||
      '';

    if (!rawRegistrationToken) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_REGISTRATION_TOKEN',
        message: 'Temporary Google registration token is required. Please restart Google Sign-Up.'
      });
    }

    const tokenHash = hashRegistrationToken(rawRegistrationToken);
    const pending = await dbHelper.pendingRegistrations.findByTokenHash(tokenHash);

    if (!pending || pending.purpose === 'link') {
      return res.status(401).json({
        success: false,
        code: 'INVALID_REGISTRATION_TOKEN',
        message: 'Invalid or expired Google registration session. Please start Google Sign-Up again.'
      });
    }

    if (pending.used) {
      return res.status(401).json({
        success: false,
        code: 'REGISTRATION_TOKEN_USED',
        message: 'This Google registration session has already been completed.'
      });
    }

    if (!pending.expiresAt || new Date(pending.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({
        success: false,
        code: 'REGISTRATION_TOKEN_EXPIRED',
        message: 'Your Google registration session has expired. Please select your Google account again.'
      });
    }

    // Never trust frontend-supplied Google identity, verified email, or role
    const rawFirstName = String(body.firstName || '').trim();
    const rawLastName = String(body.lastName || '').trim();
    const combinedFromParts = `${rawFirstName} ${rawLastName}`.trim();
    const cleanName = String(combinedFromParts || body.fullName || body.name || pending.name || '').trim();
    const firstName = rawFirstName || pending.firstName || cleanName.split(/\s+/)[0] || '';
    const lastName = rawLastName || pending.lastName || cleanName.split(/\s+/).slice(1).join(' ') || '';
    const cleanPhone = String(body.phoneNumber || body.phone || body.mobile || '').trim();
    const rawAccountType = String(body.accountType || '').trim().toLowerCase();
    const accountType = rawAccountType === 'organization' ? 'organization' : (rawAccountType === 'individual' ? 'individual' : '');
    const organization = String(body.organization || body.companyName || '').trim();
    const finalCountry = String(body.country || '').trim();
    const finalState = String(body.state || finalCountry).trim() || finalCountry;
    const finalPhoto = String(pending.picture || body.profilePicture || body.photoURL || '').trim();

    if (!firstName || firstName.length < 1) {
      return res.status(400).json({ success: false, field: 'firstName', message: 'First name is required.' });
    }
    if (!lastName || lastName.length < 1) {
      return res.status(400).json({ success: false, field: 'lastName', message: 'Last name is required.' });
    }
    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ success: false, field: 'name', message: 'Full name is required (at least 2 characters).' });
    }
    if (!cleanPhone || !validatePhone(cleanPhone)) {
      return res.status(400).json({ success: false, field: 'mobile', message: 'Please provide a valid phone number (7–15 digits).' });
    }
    if (!accountType) {
      return res.status(400).json({ success: false, field: 'accountType', message: 'Please select a valid account type (Individual or Organization).' });
    }
    if (accountType === 'organization' && !organization) {
      return res.status(400).json({ success: false, field: 'organization', message: 'Company or organization name is required for organization accounts.' });
    }
    if (!finalCountry) {
      return res.status(400).json({ success: false, field: 'country', message: 'Please select your country.' });
    }

    const consentErr = validateExplicitConsent(body);
    if (consentErr) {
      return res.status(400).json({ success: false, field: consentErr.field, message: consentErr.message });
    }

    const existingByGoogle = await dbHelper.users.findOne('googleId', pending.googleId);
    const existingByEmail = await dbHelper.users.findOne('email', pending.email);
    const completedExisting =
      (existingByGoogle && existingByGoogle.registrationCompleted !== false) ||
      (existingByEmail && existingByEmail.registrationCompleted !== false);
    if (completedExisting) {
      return res.status(409).json({
        success: false,
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'An account with this email or Google identity already exists. Please sign in instead.'
      });
    }
    const incompleteExisting = existingByGoogle || existingByEmail || null;

    // Consume single-use token atomically before writing permanent user
    const consumed = await dbHelper.pendingRegistrations.consume(tokenHash);
    if (!consumed) {
      return res.status(401).json({
        success: false,
        code: 'REGISTRATION_TOKEN_USED',
        message: 'Invalid, expired, or already-used registration token.'
      });
    }

    if (auth) {
      try {
        await auth.createUser({
          email: pending.email,
          emailVerified: true,
          displayName: cleanName,
          photoURL: finalPhoto || undefined
        });
      } catch (fbErr) {
        if (fbErr.code !== 'auth/email-already-exists') {
          console.warn('Firebase Auth Google user sync warning:', fbErr.message);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const presentedVersions = resolvePresentedVersions(body);
    const { legalAcceptance, termsConsent, privacyAcknowledgement } = await recordUserConsents(
      pending.email,
      pending.email,
      'google',
      presentedVersions
    );

    const newUser = {
      ...(incompleteExisting || {}),
      id: incompleteExisting?.id || pending.email,
      uid: pending.googleId,
      googleId: pending.googleId,
      googleSub: pending.googleId,
      username: cleanName,
      name: cleanName,
      firstName,
      lastName,
      email: pending.email,
      photoURL: finalPhoto,
      profilePicture: finalPhoto,
      provider: 'google',
      emailVerified: true,
      registrationCompleted: true,
      accountType,
      companyName: organization || '',
      organization: organization || '',
      clientId: organization || pending.email,
      mobile: cleanPhone,
      phoneNumber: cleanPhone,
      country: finalCountry,
      state: finalState,
      role: incompleteExisting?.role || 'client',
      legalAcceptance,
      legalAcceptanceHistory: [legalAcceptance],
      termsConsent,
      privacyAcknowledgement,
      createdAt: incompleteExisting?.createdAt || nowIso,
      lastLogin: nowIso,
      lastLoginAt: nowIso
    };

    await dbHelper.users.save(newUser.id, newUser);
    res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
    await issueJwtSession(res, req, newUser);

    await dispatchRegistrationNotifications({
      name: cleanName,
      email: pending.email,
      mobile: cleanPhone,
      companyName: organization || 'Individual',
      providerLabel: 'Google Sign-Up'
    });

    await writeAuditLog(newUser.id, pending.email, 'USER_SIGNUP_GOOGLE', 'Completed Google registration with explicit consent', req);

    return res.status(201).json({
      success: true,
      isNewUser: true,
      message: 'Google registration completed successfully',
      user: sanitizeUserResponse(newUser)
    });
  } catch (error) {
    console.error('Google onboard error:', error);
    return res.status(500).json({ success: false, message: 'Server error completing Google registration' });
  }
};

router.post('/google', loginLimiter, csrfCheck, handleGoogleAuth);
router.post('/google-onboard', signupLimiter, csrfCheck, handleGoogleOnboard);

// Resume incomplete Google registration securely from short-lived HttpOnly cookie
router.get('/google-pending', async (req, res) => {
  try {
    const raw = req.cookies && typeof req.cookies[PENDING_REG_COOKIE] === 'string'
      ? req.cookies[PENDING_REG_COOKIE].trim()
      : '';
    if (!raw) {
      return res.status(404).json({ success: false, message: 'No pending Google registration session.' });
    }
    const pending = await dbHelper.pendingRegistrations.findByTokenHash(hashRegistrationToken(raw));
    if (!pending || pending.used || pending.purpose === 'link') {
      res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
      return res.status(404).json({ success: false, message: 'Pending Google registration session not found.' });
    }
    if (!pending.expiresAt || new Date(pending.expiresAt).getTime() <= Date.now()) {
      res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
      return res.status(401).json({ success: false, code: 'REGISTRATION_TOKEN_EXPIRED', message: 'Google registration session expired.' });
    }
    return res.status(200).json({
      success: true,
      registrationToken: raw,
      expiresAt: pending.expiresAt,
      prefill: {
        firstName: pending.firstName || '',
        lastName: pending.lastName || '',
        name: pending.name || '',
        email: pending.email,
        picture: pending.picture || '',
        emailVerified: true
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to check pending Google registration.' });
  }
});

// Cancel pending Google registration session
router.post('/google-cancel', csrfCheck, (req, res) => {
  res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
  return res.status(200).json({ success: true });
});

// Securely link Google identity to an existing email/password account after password verification
router.post('/google-link', loginLimiter, csrfCheck, async (req, res) => {
  try {
    const rawLinkToken = typeof req.body?.linkToken === 'string' ? req.body.linkToken.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawLinkToken || !password) {
      return res.status(400).json({ success: false, message: 'Link token and your existing account password are required.' });
    }

    const tokenHash = hashRegistrationToken(rawLinkToken);
    const pending = await dbHelper.pendingRegistrations.findByTokenHash(tokenHash);
    if (!pending || pending.purpose !== 'link' || pending.used) {
      return res.status(401).json({ success: false, message: 'Invalid or expired account linking session.' });
    }
    if (!pending.expiresAt || new Date(pending.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({ success: false, message: 'Account linking session expired. Please sign in with Google again.' });
    }

    const user = await dbHelper.users.findOne('email', pending.email);
    if (!user || !user.password) {
      return res.status(404).json({ success: false, message: 'Target account not found or has no password set.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      await writeAuditLog(user.id || pending.email, pending.email, 'GOOGLE_LINK_FAILED', 'Incorrect password during Google account linking', req);
      return res.status(401).json({ success: false, message: 'Incorrect password. Account linking denied.' });
    }

    const consumed = await dbHelper.pendingRegistrations.consume(tokenHash);
    if (!consumed) {
      return res.status(401).json({ success: false, message: 'Account linking token already used or expired.' });
    }

    const nowIso = new Date().toISOString();
    user.googleId = pending.googleId;
    user.googleSub = pending.googleId;
    user.uid = user.uid || pending.googleId;
    user.emailVerified = true;
    user.registrationCompleted = true;
    user.lastLogin = nowIso;
    user.lastLoginAt = nowIso;
    if (pending.picture && !user.photoURL) user.photoURL = pending.picture;
    user.authProviders = Array.from(new Set([...(Array.isArray(user.authProviders) ? user.authProviders : [user.provider || 'local']), 'google']));

    await dbHelper.users.save(user.id || pending.email, user);
    await writeAuditLog(user.id || pending.email, pending.email, 'GOOGLE_ACCOUNT_LINKED', 'Verified password and linked Google identity', req);

    await issueJwtSession(res, req, user);
    return res.status(200).json({
      success: true,
      message: 'Google Sign-In linked to your account successfully.',
      user: sanitizeUserResponse(user)
    });
  } catch (err) {
    console.error('Google link error:', err);
    return res.status(500).json({ success: false, message: 'Server error linking Google account.' });
  }
});

// Issue CSRF cookie explicitly for static-hosted SPAs
router.get('/csrf-token', csrfInit, (req, res) => {
  return res.status(200).json({ success: true });
});

// Exchange verified Firebase ID token for unified httpOnly backend JWT session cookie
router.post('/firebase-session', loginLimiter, csrfCheck, async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Firebase ID token is required.' });
    }
    if (!auth) {
      return res.status(503).json({ success: false, message: 'Firebase Admin Auth is not configured.' });
    }
    const decodedToken = await auth.verifyIdToken(idToken);
    if (!decodedToken || !decodedToken.email) {
      return res.status(401).json({ success: false, message: 'Invalid Firebase ID token.' });
    }
    if (decodedToken.email_verified !== true) {
      return res.status(401).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Google/Firebase email address must be verified.'
      });
    }

    const cleanEmail = decodedToken.email.trim().toLowerCase();

    // Allowlisted verified Firebase/Google emails go directly to Admin Portal (W1–W4)
    if (ADMIN_GOOGLE_ALLOWLIST[cleanEmail]) {
      const displayName = String(decodedToken.name || cleanEmail.split('@')[0]).trim();
      const parts = displayName.split(/\s+/);
      return signInAllowlistedGoogleAdmin({
        cleanEmail,
        sub: String(decodedToken.uid || decodedToken.sub || '').trim(),
        displayName,
        firstName: parts[0] || '',
        lastName: parts.slice(1).join(' ') || '',
        picture: String(decodedToken.picture || '').trim(),
        req,
        res,
        source: 'Firebase Auth'
      });
    }

    const user = await dbHelper.users.findOne('email', cleanEmail);
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account found. Please sign up first.'
      });
    }
    if (String(user.status || 'active').toLowerCase() === 'inactive') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_INACTIVE',
        message: 'This account is currently inactive. Please contact an administrator.'
      });
    }

    await issueJwtSession(res, req, user);
    return res.status(200).json({
      success: true,
      user: sanitizeUserResponse(user)
    });
  } catch (err) {
    console.warn('Firebase session exchange failed:', err.message);
    return res.status(401).json({ success: false, message: 'Invalid or expired Firebase token.' });
  }
});

// Logout (revokes current session ID server-side)
router.post('/logout', csrfCheck, async (req, res) => {
  const token = req.cookies.token;
  let email = 'GUEST';
  let userId = null;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      email = decoded.email || 'GUEST';
      userId = decoded.userId || null;
      if (decoded.sid && decoded.userId) {
        const user = await dbHelper.users.findById(decoded.userId);
        if (user) {
          const existingRevoked = Array.isArray(user.revokedSessionIds) ? user.revokedSessionIds : [];
          user.revokedSessionIds = Array.from(new Set([...existingRevoked, decoded.sid])).slice(-50);
          user.activeSessions = (Array.isArray(user.activeSessions) ? user.activeSessions : []).filter(
            (s) => s && s.sid !== decoded.sid
          );
          await dbHelper.users.save(user.id || user.email, user);
        }
      }
    } catch (e) {}
  }
  const csrfClearOpts = { ...getCsrfCookieOptions(req) };
  delete csrfClearOpts.maxAge;
  res.clearCookie('token', getAuthCookieClearOptions(req));
  res.clearCookie('csrfToken', csrfClearOpts);
  await writeAuditLog(userId, email, 'LOGOUT_SUCCESS', 'Logged out and revoked session', req);
  return res.json({ success: true, message: 'Logged out successfully' });
});

// Clear Session
router.get('/clear-session', (req, res) => {
  const csrfClearOpts = { ...getCsrfCookieOptions(req) };
  delete csrfClearOpts.maxAge;
  res.clearCookie('token', getAuthCookieClearOptions(req));
  res.clearCookie('csrfToken', csrfClearOpts);
  return res.json({ success: true, message: 'Session cleared successfully' });
});

// Non-throwing session probe for browser UI (avoids noisy 401 console errors when logged out)
router.get('/session', async (req, res) => {
  try {
    const token = req.cookies && req.cookies.token;
    if (!token) {
      return res.status(200).json({ success: true, authenticated: false, user: null });
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);
    if (!user || user.registrationCompleted === false || isSessionRevoked(user, decoded)) {
      res.clearCookie('token', getAuthCookieClearOptions(req));
      return res.status(200).json({ success: true, authenticated: false, user: null });
    }
    return res.status(200).json({
      success: true,
      authenticated: true,
      user: {
        ...sanitizeUserResponse(user),
        currentSessionId: decoded.sid || null
      }
    });
  } catch {
    res.clearCookie('token', getAuthCookieClearOptions(req));
    return res.status(200).json({ success: true, authenticated: false, user: null });
  }
});

// Get current user session info (strict 401 for unauthenticated API callers)
router.get('/me', async (req, res) => {
  try {
    const token = req.cookies.token;
    if (!token) {
      console.log('🔴 [/me] No token found in cookies.');
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);

    if (!user || user.registrationCompleted === false || isSessionRevoked(user, decoded)) {
      console.log(`🔴 [/me] User not found, session revoked, or registration incomplete for ID: ${decoded.userId}`);
      res.clearCookie('token', getAuthCookieClearOptions(req));
      return res.status(401).json({ success: false, message: 'User session has expired or registration is incomplete' });
    }

    console.log(`🟢 [/me] Success! Decoded ID: ${decoded.userId} -> Found: ${user.id} (${user.role})`);
    return res.json({
      success: true,
      user: {
        ...sanitizeUserResponse(user),
        currentSessionId: decoded.sid || null
      }
    });
  } catch (error) {
    console.log(`🔴 [/me] JWT verify failed or error: ${error.message}`);
    res.clearCookie('token', getAuthCookieClearOptions(req));
    return res.status(401).json({ success: false, message: 'Invalid or expired session token' });
  }
});

// Helper to authenticate cookie-based session for consent/account routes
const resolveAuthenticatedUser = async (req, res) => {
  const token = req.cookies && req.cookies.token;
  if (!token) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return null;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);
    if (!user || user.registrationCompleted === false || isSessionRevoked(user, decoded)) {
      res.status(401).json({ success: false, message: 'User session is invalid or incomplete' });
      return null;
    }
    return user;
  } catch (err) {
    res.status(401).json({ success: false, message: 'Invalid or expired session token' });
    return null;
  }
};

// Public: Current legal policy versions and metadata
router.get('/legal-policies', (req, res) => {
  return res.json({
    success: true,
    policies: {
      terms: {
        version: LEGAL_POLICIES.terms.currentVersion,
        minRequiredVersion: LEGAL_POLICIES.terms.minRequiredVersion,
        effectiveDate: LEGAL_POLICIES.terms.effectiveDate,
        url: LEGAL_POLICIES.terms.url,
        title: LEGAL_POLICIES.terms.title
      },
      privacy: {
        version: LEGAL_POLICIES.privacy.currentVersion,
        minRequiredVersion: LEGAL_POLICIES.privacy.minRequiredVersion,
        effectiveDate: LEGAL_POLICIES.privacy.effectiveDate,
        url: LEGAL_POLICIES.privacy.url,
        title: LEGAL_POLICIES.privacy.title
      }
    }
  });
});

// Authenticated: View user's consent status and non-sensitive consent history
router.get('/consent-status', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const status = evaluateUserConsentStatus(user);
    const rawHistory = await dbHelper.consents.findByUserId(user.id || user.email);
    const consentHistory = (Array.isArray(rawHistory) ? rawHistory : [])
      .map((entry) => ({
        id: entry.id,
        consentType: entry.consentType,
        accepted: entry.accepted === true,
        version: entry.version || null,
        timestamp: entry.timestamp || null,
        registrationMethod: entry.registrationMethod || entry.provider || 'unknown'
      }))
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    return res.json({
      success: true,
      ...status,
      deletionRequestedAt: user.deletionRequestedAt || null,
      consentHistory
    });
  } catch (error) {
    console.error('Consent status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve consent status.' });
  }
});

// Authenticated: Accept or renew acceptance of current legal policies (preserves history)
router.post('/accept-policies', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const body = req.body || {};
    const consentErr = validateExplicitConsent(body);
    if (consentErr) {
      return res.status(400).json({ success: false, field: consentErr.field, message: consentErr.message });
    }

    const presentedVersions = resolvePresentedVersions(body);
    const registrationMethod = user.legalAcceptance?.registrationMethod || user.provider || 'existing_account_renewal';
    const { legalAcceptance, termsConsent, privacyAcknowledgement } = await recordUserConsents(
      user.id || user.email,
      user.email,
      registrationMethod,
      presentedVersions
    );

    const priorHistory = Array.isArray(user.legalAcceptanceHistory) ? [...user.legalAcceptanceHistory] : [];
    if (user.legalAcceptance && priorHistory.length === 0) {
      priorHistory.push(user.legalAcceptance);
    }
    priorHistory.push(legalAcceptance);

    user.legalAcceptance = legalAcceptance;
    user.legalAcceptanceHistory = priorHistory;
    user.termsConsent = termsConsent;
    user.privacyAcknowledgement = privacyAcknowledgement;

    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(
      user.id || user.email,
      user.email,
      'POLICY_CONSENT_ACCEPTED',
      `Accepted Terms v${legalAcceptance.termsVersion} & Privacy v${legalAcceptance.privacyVersion}`,
      req
    );

    return res.json({
      success: true,
      message: 'Policy acceptance recorded successfully.',
      user: sanitizeUserResponse(user),
      legalStatus: evaluateUserConsentStatus(user)
    });
  } catch (error) {
    console.error('Accept policies error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record policy acceptance.' });
  }
});

// Authenticated: Record withdrawal of optional/non-essential consent or log inquiry
router.post('/withdraw-consent', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const scope = typeof req.body?.scope === 'string' ? req.body.scope.trim() : 'optional_communications';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const nowIso = new Date().toISOString();

    await dbHelper.consents.save({
      userId: user.id || user.email,
      email: user.email,
      consentType: `withdrawal_${scope}`,
      accepted: false,
      timestamp: nowIso,
      version: LEGAL_POLICIES.privacy.currentVersion,
      provider: user.provider || 'local',
      registrationMethod: 'user_withdrawal',
      reason
    });

    await writeAuditLog(
      user.id || user.email,
      user.email,
      'CONSENT_WITHDRAWAL_RECORDED',
      `Recorded consent withdrawal for scope: ${scope}`,
      req
    );

    return res.json({
      success: true,
      message: 'Your consent preference update has been recorded. Essential processing required for active services can only be terminated via account deletion.',
      recordedAt: nowIso
    });
  } catch (error) {
    console.error('Withdraw consent error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record consent withdrawal.' });
  }
});

// Authenticated: Request account deletion (DPDP Act 2023 right to erasure)
router.post('/request-deletion', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const confirmEmail = String(req.body?.confirmEmail || '').trim().toLowerCase();
    const currentPassword = String(req.body?.currentPassword || '');
    if (!confirmEmail || confirmEmail !== String(user.email || '').trim().toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your exact account email address to confirm the deletion request.'
      });
    }
    if (user.password) {
      if (!currentPassword) {
        return res.status(400).json({
          success: false,
          message: 'Current password is required to confirm an account deletion request.'
        });
      }
      const passwordOk = await bcrypt.compare(currentPassword, user.password);
      if (!passwordOk) {
        return res.status(401).json({
          success: false,
          message: 'Current password is incorrect.'
        });
      }
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const nowIso = new Date().toISOString();

    user.deletionRequestedAt = nowIso;
    user.deletionRequestReason = reason;
    await dbHelper.users.save(user.id || user.email, user);

    await writeAuditLog(
      user.id || user.email,
      user.email,
      'ACCOUNT_DELETION_REQUESTED',
      reason ? `User requested account deletion: ${reason}` : 'User requested account deletion',
      req
    );

    return res.json({
      success: true,
      message: 'Your account deletion request has been logged. Our privacy team will process erasure of non-mandatory personal data subject to applicable legal retention obligations.',
      deletionRequestedAt: nowIso
    });
  } catch (error) {
    console.error('Account deletion request error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit account deletion request.' });
  }
});

module.exports = router;
