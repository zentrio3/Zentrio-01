const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { dbHelper, auth } = require('../../database/db');
const {
  JWT_SECRET,
  validateEmail,
  validatePhone,
  getPasswordPolicyError,
  csrfInit,
  csrfCheck,
  getAuthCookieClearOptions,
  getCsrfCookieOptions,
  writeAuditLog
} = require('../../middleware/security');
const { sanitizeUserResponse } = require('../../utils/userProfile');
const {
  ADMIN_GOOGLE_ALLOWLIST,
  signupLimiter,
  loginLimiter,
  isSessionRevoked,
  issueJwtSession,
  signInAllowlistedGoogleAdmin,
  validateExplicitConsent,
  resolvePresentedVersions,
  recordUserConsents,
  dispatchRegistrationNotifications,
  verifyFirebaseCredentials
} = require('../../services/authService');

const router = express.Router();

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
        await auth.createUser({ email: cleanEmail, password, displayName: cleanName });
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
    if (requireOtp) await dbHelper.otps.delete(cleanEmail);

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

router.post('/login', loginLimiter, csrfCheck, async (req, res) => {
  try {
    const { email, password, role } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    const queryStr = (email || '').trim().toLowerCase();
    const idMap = {
      admin001: 'admin_owner', admin: 'admin_owner', admin_owner: 'admin_owner',
      w1: 'syedrashid_w1', syedrashid_w1: 'syedrashid_w1',
      w2: 'pushparaj_w2', pushparaj_w2: 'pushparaj_w2',
      w3: 'gowrisankar_w3', gowrisankar_w3: 'gowrisankar_w3',
      w4: 'rishigesh_w4', rishigesh_w4: 'rishigesh_w4'
    };
    const targetId = (idMap[queryStr] || queryStr).toLowerCase();

    const allUsers = await dbHelper.users.getAll();
    const user = allUsers.find((u) =>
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
    if (role && user.role !== role) {
      return res.status(403).json({
        success: false,
        message: `Access restricted. This page is only for ${role}s, but your account is registered as a ${user.role}.`
      });
    }

    if (user.provider === 'google' && !user.password) {
      return res.status(400).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_USE_GOOGLE',
        message: 'This account was created with Google Sign-Up. Please sign in using Google or reset your password.'
      });
    }

    let isAuthenticated = false;
    if (user.password) {
      isAuthenticated = await bcrypt.compare(password, user.password);
    }
    if (!isAuthenticated && !user.password && auth && process.env.FIREBASE_API_KEY) {
      try {
        await verifyFirebaseCredentials(user.email || email, password);
        isAuthenticated = true;
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(password, salt);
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

router.get('/csrf-token', csrfInit, (req, res) => res.status(200).json({ success: true }));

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
      return res.status(404).json({ success: false, code: 'ACCOUNT_NOT_FOUND', message: 'No account found. Please sign up first.' });
    }
    if (String(user.status || 'active').toLowerCase() === 'inactive') {
      return res.status(403).json({ success: false, code: 'ACCOUNT_INACTIVE', message: 'This account is currently inactive. Please contact an administrator.' });
    }

    await issueJwtSession(res, req, user);
    return res.status(200).json({ success: true, user: sanitizeUserResponse(user) });
  } catch (err) {
    console.warn('Firebase session exchange failed:', err.message);
    return res.status(401).json({ success: false, message: 'Invalid or expired Firebase token.' });
  }
});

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
    } catch {}
  }
  const csrfClearOpts = { ...getCsrfCookieOptions(req) };
  delete csrfClearOpts.maxAge;
  res.clearCookie('token', getAuthCookieClearOptions(req));
  res.clearCookie('csrfToken', csrfClearOpts);
  await writeAuditLog(userId, email, 'LOGOUT_SUCCESS', 'Logged out and revoked session', req);
  return res.json({ success: true, message: 'Logged out successfully' });
});

router.get('/clear-session', (req, res) => {
  const csrfClearOpts = { ...getCsrfCookieOptions(req) };
  delete csrfClearOpts.maxAge;
  res.clearCookie('token', getAuthCookieClearOptions(req));
  res.clearCookie('csrfToken', csrfClearOpts);
  return res.json({ success: true, message: 'Session cleared successfully' });
});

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
      user: { ...sanitizeUserResponse(user), currentSessionId: decoded.sid || null }
    });
  } catch {
    res.clearCookie('token', getAuthCookieClearOptions(req));
    return res.status(200).json({ success: true, authenticated: false, user: null });
  }
});

router.get('/me', async (req, res) => {
  try {
    const token = req.cookies.token;
    if (!token) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);

    if (!user || user.registrationCompleted === false || isSessionRevoked(user, decoded)) {
      res.clearCookie('token', getAuthCookieClearOptions(req));
      return res.status(401).json({ success: false, message: 'User session has expired or registration is incomplete' });
    }

    return res.json({
      success: true,
      user: { ...sanitizeUserResponse(user), currentSessionId: decoded.sid || null }
    });
  } catch {
    res.clearCookie('token', getAuthCookieClearOptions(req));
    return res.status(401).json({ success: false, message: 'Invalid or expired session token' });
  }
});

module.exports = router;
