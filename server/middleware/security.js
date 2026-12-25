const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { db, dbHelper } = require('../database/db');

const getJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL SECURITY ERROR: JWT_SECRET environment variable must be set (min 16 chars) in production.');
  }
  if (!global.__zentrioEphemeralJwtSecret) {
    global.__zentrioEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn('⚠️ [Security] JWT_SECRET is not set; using an ephemeral per-process secret for non-production.');
  }
  return global.__zentrioEphemeralJwtSecret;
};

const JWT_SECRET = getJwtSecret();

const MOCK_DIR = process.env.VERCEL ? '/tmp' : path.resolve(__dirname, '../../database/backups');
const MOCK_AUDIT_PATH = path.join(MOCK_DIR, 'audit_logs.json');

// On Vercel, copy committed audit logs to /tmp on startup if they don't exist yet
if (process.env.VERCEL) {
  const sourceAudit = path.join(__dirname, '../../database/backups/audit_logs.json');
  if (fs.existsSync(sourceAudit) && !fs.existsSync(MOCK_AUDIT_PATH)) {
    try { fs.copyFileSync(sourceAudit, MOCK_AUDIT_PATH); } catch (e) {}
  }
}

const normalizeOrigin = (val) => {
  if (!val || typeof val !== 'string') return '';
  try {
    return new URL(val.trim()).origin.toLowerCase();
  } catch {
    return '';
  }
};

const getAllowedOrigins = (req) => {
  const allowed = new Set();
  const candidates = [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : ''
  ];

  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (origin) allowed.add(origin);
  }

  if (req && req.headers && req.headers.host) {
    const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const requestOrigin = normalizeOrigin(`${proto}://${req.headers.host}`);
    if (requestOrigin) allowed.add(requestOrigin);
  }

  if (process.env.NODE_ENV !== 'production') {
    [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:4321',
      'http://127.0.0.1:4321',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5174'
    ].forEach((o) => allowed.add(o));

    // Allow LAN testing from phones/tablets on private RFC1918 networks in dev only
    const reqOrigin = normalizeOrigin(req && req.headers ? req.headers.origin : '');
    if (/^http:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(reqOrigin)) {
      allowed.add(reqOrigin);
    }
  }

  return allowed;
};

const getCookieSecurityFlags = (req) => {
  const rawSameSite = (process.env.COOKIE_SAME_SITE || 'lax').trim().toLowerCase();
  const sameSite = ['lax', 'strict', 'none'].includes(rawSameSite) ? rawSameSite : 'lax';
  const isHttps =
    process.env.NODE_ENV === 'production' ||
    Boolean(req && req.secure) ||
    Boolean(req && req.headers && String(req.headers['x-forwarded-proto'] || '').includes('https'));
  const secure = sameSite === 'none' ? true : isHttps;
  return { sameSite, secure };
};

const getAuthCookieOptions = (req, maxAge = 7 * 24 * 60 * 60 * 1000) => {
  const { sameSite, secure } = getCookieSecurityFlags(req);
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge
  };
};

const getAuthCookieClearOptions = (req) => {
  const { sameSite, secure } = getCookieSecurityFlags(req);
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/'
  };
};

const getCsrfCookieOptions = (req) => {
  const { sameSite, secure } = getCookieSecurityFlags(req);
  return {
    httpOnly: false, // Readable by frontend JS to send via X-CSRF-Token header
    secure,
    sameSite,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
};

// CORS + Origin enforcement with credentials support
const corsMiddleware = (req, res, next) => {
  const rawOrigin = req.headers.origin;
  if (!rawOrigin) {
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  }

  const origin = normalizeOrigin(rawOrigin);
  const allowedOrigins = getAllowedOrigins(req);

  if (!origin || !allowedOrigins.has(origin)) {
    return res.status(403).json({
      success: false,
      message: 'Origin not allowed by CORS policy.'
    });
  }

  res.setHeader('Access-Control-Allow-Origin', rawOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, Authorization');
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
};

const originCheck = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const allowedOrigins = getAllowedOrigins(req);
  const rawOrigin = req.headers.origin;
  if (rawOrigin) {
    const origin = normalizeOrigin(rawOrigin);
    if (!origin || !allowedOrigins.has(origin)) {
      return res.status(403).json({
        success: false,
        message: 'Security validation failed: Request origin is not permitted.'
      });
    }
    return next();
  }

  const rawReferer = req.headers.referer;
  if (rawReferer) {
    const refererOrigin = normalizeOrigin(rawReferer);
    if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
      return res.status(403).json({
        success: false,
        message: 'Security validation failed: Referer origin is not permitted.'
      });
    }
  }

  return next();
};

// Memory-based Rate Limiter Store
const rateLimitStore = {};

// Periodically clean up expired entries to handle high traffic safely without memory leaks
setInterval(() => {
  const now = Date.now();
  for (const key in rateLimitStore) {
    if (rateLimitStore[key].resetTime < now) {
      delete rateLimitStore[key];
    }
  }
}, 60000).unref();

const rateLimiter = (options) => {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${options.prefix || 'req'}:${ip}`;
    const now = Date.now();

    if (!rateLimitStore[key]) {
      rateLimitStore[key] = { count: 1, resetTime: now + (options.windowMs || 60000) };
      return next();
    }

    const record = rateLimitStore[key];
    if (now > record.resetTime) {
      record.count = 1;
      record.resetTime = now + (options.windowMs || 60000);
      return next();
    }

    record.count++;
    if (record.count > (options.max || 60)) {
      return res.status(429).json({
        success: false,
        message: options.message || 'Too many requests. Please try again later.'
      });
    }
    next();
  };
};

// Input validation helpers
const validateEmail = (email) => {
  if (!email || typeof email !== 'string') return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

const validatePhone = (phone) => {
  if (!phone || typeof phone !== 'string') return false;
  const cleaned = phone.trim();
  if (!/^[+\d()\s.-]+$/.test(cleaned)) return false;
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
};

const getPasswordPolicyError = (password) => {
  if (!password || typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  return null;
};

const validatePassword = (password) => {
  return getPasswordPolicyError(password) === null;
};

// Custom XSS Sanitizer Middleware (recursive for nested objects & arrays)
const SKIP_SANITIZE_KEYS = new Set([
  'password',
  'confirmPassword',
  'currentPassword',
  'newPassword',
  'credential',
  'idToken',
  'token',
  'rawBody'
]);

const sanitizeString = (val) => {
  return val
    .replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/g, '')
    .replace(/on\w+='[^']*'/g, '')
    .replace(/javascript:[^\s]*/gi, '')
    .replace(/data:text\/html[^\s]*/gi, '')
    .replace(/[<>]/g, (tag) => ({ '<': '&lt;', '>': '&gt;' }[tag] || tag));
};

const sanitizeValue = (val, depth = 0) => {
  if (depth > 10 || val === null || val === undefined) return val;
  if (typeof val === 'string') return sanitizeString(val);
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out = {};
    for (const key of Object.keys(val)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      if (SKIP_SANITIZE_KEYS.has(key)) {
        out[key] = val[key];
      } else {
        out[key] = sanitizeValue(val[key], depth + 1);
      }
    }
    return out;
  }
  return val;
};

const xssSanitizer = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body, 0);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query, 0);
  }
  next();
};

// CSRF Double Submit Cookie Protection
const csrfInit = (req, res, next) => {
  let csrfToken = req.cookies && req.cookies.csrfToken;
  if (!csrfToken) {
    csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie('csrfToken', csrfToken, getCsrfCookieOptions(req));
  }
  next();
};

const timingSafeEqualStrings = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const PRE_AUTH_OR_PUBLIC_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/signup',
  '/api/auth/google',
  '/api/auth/google-onboard',
  '/api/auth/firebase-session',
  '/api/auth/register-otp',
  '/api/auth/verify-otp',
  '/api/auth/resend-otp',
  '/api/auth/register-mobile-otp',
  '/api/auth/verify-mobile-otp',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/subscribe',
  '/api/contact',
  '/api/feedback'
];

const csrfCheck = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const fullPath = (req.originalUrl || req.baseUrl || req.path || '').split('?')[0];
  if (fullPath.includes('/webhook')) {
    return next();
  }

  // Enforce Origin / Referer validation first
  let originBlocked = false;
  originCheck(req, {
    status: (code) => ({
      json: (payload) => {
        originBlocked = true;
        res.status(code).json(payload);
      }
    })
  }, () => {});
  if (originBlocked) return;

  const hasAuthCookie = Boolean(req.cookies && req.cookies.token);
  const cookieToken = req.cookies && req.cookies.csrfToken;
  const headerToken = req.headers['x-csrf-token'] || (req.body && req.body._csrf);

  // Allow initial pre-auth/public submissions before a CSRF cookie has been issued,
  // provided no auth cookie is present and originCheck passed.
  const isPreAuthPublic = PRE_AUTH_OR_PUBLIC_PATHS.some((p) => fullPath === p || fullPath.startsWith(`${p}/`));
  if (!hasAuthCookie && !cookieToken && isPreAuthPublic) {
    return next();
  }

  if (!cookieToken || !headerToken || !timingSafeEqualStrings(String(cookieToken), String(headerToken))) {
    return res.status(403).json({
      success: false,
      message: 'Security validation failed: CSRF token mismatch or missing.'
    });
  }

  return next();
};

// Shared JWT Cookie Authentication Middleware
const authenticate = async (req, res, next) => {
  try {
    const token = req.cookies && req.cookies.token;
    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHENTICATED',
        message: 'Authentication required. Please log in.'
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);

    if (!user) {
      res.clearCookie('token', getAuthCookieClearOptions(req));
      return res.status(401).json({
        success: false,
        code: 'SESSION_EXPIRED',
        message: 'Session expired or user not found.'
      });
    }

    const isRevoked =
      (decoded.sid && Array.isArray(user.revokedSessionIds) && user.revokedSessionIds.includes(decoded.sid)) ||
      (user.sessionsRevokedBefore && decoded.iat && decoded.iat * 1000 < Number(user.sessionsRevokedBefore));
    if (isRevoked) {
      res.clearCookie('token', getAuthCookieClearOptions(req));
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'This session has been revoked. Please sign in again.'
      });
    }

    const { password, ...safeUser } = user;
    req.user = safeUser;
    req.sessionId = decoded.sid || null;
    return next();
  } catch (error) {
    res.clearCookie('token', getAuthCookieClearOptions(req));
    return res.status(401).json({
      success: false,
      code: 'SESSION_EXPIRED',
      message: 'Invalid or expired session token.'
    });
  }
};

const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHENTICATED',
      message: 'Authentication required.'
    });
  }
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());
  if (normalizedAllowed.includes('admin') && isAdminUser(req.user)) {
    return next();
  }
  const userRole = (req.user.role || '').toLowerCase();
  if (!normalizedAllowed.includes(userRole)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'You do not have permission to access this resource.'
    });
  }
  return next();
};

const isAdminUser = (user) => {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  const userId = String(user.id || '').trim().toLowerCase();
  return role === 'admin' || role === 'admin_owner' || role === 'owner' || userId === 'admin_owner';
};

const matchesWorkerIdentity = (candidate, user) => {
  if (!candidate || !user) return false;
  const target = String(candidate).trim().toLowerCase();
  if (!target) return false;
  const identities = [user.id, user.email, user.username, user.name]
    .filter(Boolean)
    .map((val) => String(val).trim().toLowerCase());
  return identities.includes(target);
};

// HTML escaping helper for safe interpolation in emails & templates
const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Safe URL validator (http/https only)
const isSafeHttpUrl = (value) => {
  if (!value || typeof value !== 'string') return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

// Write Audit Logs to Firestore with JSON File fallback
const writeAuditLog = async (userId, userEmail, action, details, req) => {
  const timestamp = new Date();
  let rawIp = req ? (req.ip || req.socket?.remoteAddress || '127.0.0.1') : 'SYSTEM';
  if (typeof rawIp === 'string' && rawIp.includes(',')) {
    rawIp = rawIp.split(',')[0].trim();
  }
  const ip = (rawIp === '::1' || rawIp === '::ffff:127.0.0.1') ? '127.0.0.1 (Localhost)' : rawIp;
  const entry = { timestamp, userId, userEmail, action, details, ip };

  console.log(`[AUDIT LOG] ${timestamp.toISOString()} | Action: ${action} | Email: ${userEmail || 'GUEST'} | IP: ${ip}`);

  if (db) {
    try {
      await db.collection('audit_logs').add({
        timestamp: timestamp,
        userId: userId || null,
        userEmail: userEmail || null,
        action: action || null,
        details: details || null,
        ip: ip || null
      });
    } catch (dbErr) {
      console.error('[AuditLog] Failed to write entry to Firestore:', dbErr.message);
    }
  }

  // Write to local file fallback (skipped gracefully on read-only filesystems like Vercel)
  try {
    const logs = fs.existsSync(MOCK_AUDIT_PATH) ? JSON.parse(fs.readFileSync(MOCK_AUDIT_PATH, 'utf8')) : [];
    logs.push(entry);
    if (logs.length > 1000) logs.shift();
    fs.writeFileSync(MOCK_AUDIT_PATH, JSON.stringify(logs, null, 2));
  } catch (e) {
    // Silently skip on read-only filesystems (Vercel serverless)
  }
};

module.exports = {
  JWT_SECRET,
  timingSafeEqualStrings,
  rateLimiter,
  validateEmail,
  validatePhone,
  validatePassword,
  getPasswordPolicyError,
  xssSanitizer,
  csrfInit,
  csrfCheck,
  corsMiddleware,
  originCheck,
  authenticate,
  requireRole,
  isAdminUser,
  matchesWorkerIdentity,
  getAuthCookieOptions,
  getAuthCookieClearOptions,
  getCsrfCookieOptions,
  getAllowedOrigins,
  escapeHtml,
  isSafeHttpUrl,
  writeAuditLog
};
