const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');
const { OAuth2Client } = require('google-auth-library');
const { dbHelper } = require('../database/db');
const emailService = require('./emailService');
const {
  JWT_SECRET,
  rateLimiter,
  getAuthCookieOptions,
  getAuthCookieClearOptions,
  writeAuditLog
} = require('../middleware/security');
const { LEGAL_POLICIES } = require('../config/legalPolicies');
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

const signupLimiter = rateLimiter({ prefix: 'signup', windowMs: 5 * 60 * 1000, max: 15, message: 'Too many signup attempts. Please wait 5 minutes.' });
const loginLimiter = rateLimiter({ prefix: 'login', windowMs: 10 * 60 * 1000, max: 20, message: 'Too many login attempts. Please wait 10 minutes.' });
const resetLimiter = rateLimiter({ prefix: 'reset', windowMs: 15 * 60 * 1000, max: 15, message: 'Too many reset attempts. Please wait 15 minutes.' });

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
  } catch {}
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
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired session token' });
    return null;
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

  const termsConsent = { accepted: true, timestamp: nowIso, version: termsVersion };
  const privacyAcknowledgement = { acknowledged: true, timestamp: nowIso, version: privacyVersion };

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
    return { status: 400, code: 'INVALID_TOKEN_FORMAT', userMessage: 'Malformed Google ID token. Please try signing in again.', logDetail: 'Token is not a valid 3-segment JWT.' };
  }
  if (/Failed to retrieve verification certificates|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|network/i.test(rawMsg)) {
    return { status: 503, code: 'CERT_FETCH_FAILED', userMessage: 'Unable to reach Google verification servers right now. Please try again.', logDetail: `Certificate fetch error (${verifyErr?.code || 'NETWORK_ERROR'}): ${rawMsg.split('\n')[0]}` };
  }
  if (/Wrong recipient|audience/i.test(rawMsg)) {
    return { status: 401, code: 'AUDIENCE_MISMATCH', userMessage: 'Google Client ID mismatch between frontend and backend configuration.', logDetail: `Expected aud=${maskClientId(expectedClientId)}, received aud=${maskClientId(String(claims?.aud || ''))}` };
  }
  if (/Token used too late|Expiration time too far in future/i.test(rawMsg)) {
    const expIso = claims?.exp ? new Date(claims.exp * 1000).toISOString() : 'unknown';
    return { status: 401, code: 'TOKEN_EXPIRED', userMessage: 'Google ID token has expired or server clock is ahead of Google time. Please check system time and try again.', logDetail: `Server UTC=${serverUtc} (${nowSec}), token exp UTC=${expIso} (${claims?.exp || 'unknown'})` };
  }
  if (/Token used too early/i.test(rawMsg)) {
    const iatIso = claims?.iat ? new Date(claims.iat * 1000).toISOString() : 'unknown';
    return { status: 401, code: 'TOKEN_NOT_YET_VALID', userMessage: 'Google ID token is not active yet due to system clock skew. Please check system time and try again.', logDetail: `Server UTC=${serverUtc} (${nowSec}), token iat UTC=${iatIso} (${claims?.iat || 'unknown'})` };
  }
  if (/Invalid issuer/i.test(rawMsg)) {
    return { status: 401, code: 'INVALID_ISSUER', userMessage: 'Invalid Google token issuer.', logDetail: `Received iss=${String(claims?.iss || 'unknown')}` };
  }
  if (/Invalid token signature|No pem found/i.test(rawMsg)) {
    return { status: 401, code: 'INVALID_SIGNATURE', userMessage: 'Google ID token signature could not be verified.', logDetail: `Signature/PEM check failed (kid=${claims?.kid || 'unknown'}, alg=${claims?.alg || 'unknown'})` };
  }
  const sanitized = rawMsg.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]');
  return { status: 401, code: 'VERIFICATION_FAILED', userMessage: 'Google ID token verification failed. Please try signing in again.', logDetail: sanitized.slice(0, 200) };
};

const verifyFirebaseCredentials = async (email, password) => {
  const apiKey = process.env.FIREBASE_API_KEY;
  if (!apiKey) {
    console.warn('FIREBASE_API_KEY is not set. Falling back to local password verification.');
    return null;
  }
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
    const response = await axios.post(url, { email, password, returnSecureToken: true });
    return response.data;
  } catch (err) {
    const message = err.response?.data?.error?.message || err.message;
    throw new Error(message);
  }
};

module.exports = {
  PENDING_REGISTRATION_TTL_MS,
  PENDING_REG_COOKIE,
  ADMIN_GOOGLE_ALLOWLIST,
  signupLimiter,
  loginLimiter,
  resetLimiter,
  getPendingRegCookieOptions,
  hashRegistrationToken,
  recordSessionForUser,
  isSessionRevoked,
  issueJwtSession,
  resolveAuthenticatedUser,
  signInAllowlistedGoogleAdmin,
  validateExplicitConsent,
  resolvePresentedVersions,
  recordUserConsents,
  dispatchRegistrationNotifications,
  maskClientId,
  getGoogleClientId,
  getGoogleOAuthClient,
  diagnoseGoogleVerifyError,
  verifyFirebaseCredentials
};
