const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { dbHelper, auth } = require('../../database/db');
const {
  validatePhone,
  csrfCheck,
  getAuthCookieClearOptions,
  writeAuditLog
} = require('../../middleware/security');
const { sanitizeUserResponse } = require('../../utils/userProfile');
const {
  PENDING_REGISTRATION_TTL_MS,
  PENDING_REG_COOKIE,
  ADMIN_GOOGLE_ALLOWLIST,
  signupLimiter,
  loginLimiter,
  getPendingRegCookieOptions,
  hashRegistrationToken,
  issueJwtSession,
  signInAllowlistedGoogleAdmin,
  validateExplicitConsent,
  resolvePresentedVersions,
  recordUserConsents,
  dispatchRegistrationNotifications,
  maskClientId,
  getGoogleClientId,
  getGoogleOAuthClient,
  diagnoseGoogleVerifyError
} = require('../../services/authService');

const router = express.Router();

const handleGoogleAuth = async (req, res) => {
  try {
    const rawCredential = typeof req.body?.credential === 'string'
      ? req.body.credential
      : (typeof req.body?.idToken === 'string' ? req.body.idToken : '');
    const idToken = rawCredential.trim();

    if (!idToken) {
      return res.status(400).json({ success: false, code: 'MISSING_CREDENTIAL', message: 'Google ID token (credential) is required.' });
    }
    if (idToken.split('.').length !== 3) {
      return res.status(400).json({ success: false, code: 'INVALID_TOKEN_FORMAT', message: 'Malformed Google ID token. Please try signing in again.' });
    }

    const googleClientId = getGoogleClientId();
    const googleClient = getGoogleOAuthClient();
    if (!googleClientId || !googleClient) {
      return res.status(500).json({ success: false, code: 'GOOGLE_AUTH_UNCONFIGURED', message: 'Google authentication is not configured on the server.' });
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken, audience: googleClientId });
      payload = ticket.getPayload();
    } catch (verifyErr) {
      const diag = diagnoseGoogleVerifyError(verifyErr, idToken, googleClientId);
      console.warn(`⚠️ [GoogleAuth] Verification failed [${diag.code}]: ${diag.logDetail}`);
      return res.status(diag.status).json({ success: false, code: diag.code, message: diag.userMessage });
    }

    const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
    const audValid = payload && (Array.isArray(payload.aud) ? payload.aud.includes(googleClientId) : payload.aud === googleClientId);
    const notExpired = payload && typeof payload.exp === 'number' && payload.exp * 1000 > Date.now();

    if (!payload || !payload.sub || !payload.email) {
      return res.status(401).json({ success: false, code: 'INVALID_TOKEN_CLAIMS', message: 'Google token payload is missing required identity claims.' });
    }
    if (!validIssuers.includes(payload.iss)) {
      return res.status(401).json({ success: false, code: 'INVALID_ISSUER', message: 'Invalid Google token issuer.' });
    }
    if (!audValid) {
      console.warn(`⚠️ [GoogleAuth] Rejected token: AUDIENCE_MISMATCH (expected=${maskClientId(googleClientId)}, got=${maskClientId(String(payload.aud || ''))})`);
      return res.status(401).json({ success: false, code: 'AUDIENCE_MISMATCH', message: 'Google Client ID mismatch between frontend and backend configuration.' });
    }
    if (!notExpired) {
      return res.status(401).json({ success: false, code: 'TOKEN_EXPIRED', message: 'Google ID token has expired. Please sign in again.' });
    }
    if (payload.email_verified !== true) {
      return res.status(401).json({ success: false, code: 'EMAIL_NOT_VERIFIED', message: 'Google account email address is not verified.' });
    }

    const mode = req.body?.mode === 'signup' ? 'signup' : (req.body?.mode === 'signin' ? 'signin' : 'auto');
    const cleanEmail = payload.email.trim().toLowerCase();
    const displayName = (payload.name && payload.name.trim()) || cleanEmail.split('@')[0];
    const firstName = (payload.given_name && payload.given_name.trim()) || displayName.split(/\s+/)[0] || '';
    const lastName = (payload.family_name && payload.family_name.trim()) || displayName.split(/\s+/).slice(1).join(' ') || '';
    const picture = payload.picture || '';
    const googleSub = String(payload.sub).trim();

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
    if (!user) user = await dbHelper.users.findOne('googleSub', googleSub);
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

      if (!existingByEmail.password && existingByEmail.provider === 'google') {
        user = existingByEmail;
      } else if (!existingByEmail.password) {
        return res.status(409).json({
          success: false,
          code: 'EXISTING_ACCOUNT_AUTH_METHOD',
          message: 'An account with this email already exists. Please sign in using your existing authentication method.'
        });
      } else {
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
          prefill: { firstName, lastName, name: displayName, email: cleanEmail, picture, emailVerified: true }
        });
      }
    }

    if (!user || user.registrationCompleted === false) {
      if (mode === 'signin' && !user) {
        await writeAuditLog(null, cleanEmail, 'GOOGLE_SIGNIN_UNKNOWN_ACCOUNT', 'Google sign-in rejected: no existing account', req);
        return res.status(404).json({ success: false, code: 'ACCOUNT_NOT_FOUND', message: 'No account found. Please sign up first.' });
      }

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
        prefill: { firstName, lastName, name: displayName, email: cleanEmail, picture, emailVerified: true }
      });
    }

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

const handleGoogleOnboard = async (req, res) => {
  try {
    const body = req.body || {};
    const rawRegistrationToken =
      (typeof body.registrationToken === 'string' && body.registrationToken.trim()) ||
      (req.cookies && typeof req.cookies[PENDING_REG_COOKIE] === 'string' && req.cookies[PENDING_REG_COOKIE].trim()) ||
      '';

    if (!rawRegistrationToken) {
      return res.status(400).json({ success: false, code: 'INVALID_REGISTRATION_TOKEN', message: 'Temporary Google registration token is required. Please restart Google Sign-Up.' });
    }

    const tokenHash = hashRegistrationToken(rawRegistrationToken);
    const pending = await dbHelper.pendingRegistrations.findByTokenHash(tokenHash);

    if (!pending || pending.purpose === 'link') {
      return res.status(401).json({ success: false, code: 'INVALID_REGISTRATION_TOKEN', message: 'Invalid or expired Google registration session. Please start Google Sign-Up again.' });
    }
    if (pending.used) {
      return res.status(401).json({ success: false, code: 'REGISTRATION_TOKEN_USED', message: 'This Google registration session has already been completed.' });
    }
    if (!pending.expiresAt || new Date(pending.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({ success: false, code: 'REGISTRATION_TOKEN_EXPIRED', message: 'Your Google registration session has expired. Please select your Google account again.' });
    }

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

    if (!firstName) return res.status(400).json({ success: false, field: 'firstName', message: 'First name is required.' });
    if (!lastName) return res.status(400).json({ success: false, field: 'lastName', message: 'Last name is required.' });
    if (!cleanName || cleanName.length < 2) return res.status(400).json({ success: false, field: 'name', message: 'Full name is required (at least 2 characters).' });
    if (!cleanPhone || !validatePhone(cleanPhone)) return res.status(400).json({ success: false, field: 'mobile', message: 'Please provide a valid phone number (7–15 digits).' });
    if (!accountType) return res.status(400).json({ success: false, field: 'accountType', message: 'Please select a valid account type (Individual or Organization).' });
    if (accountType === 'organization' && !organization) return res.status(400).json({ success: false, field: 'organization', message: 'Company or organization name is required for organization accounts.' });
    if (!finalCountry) return res.status(400).json({ success: false, field: 'country', message: 'Please select your country.' });

    const consentErr = validateExplicitConsent(body);
    if (consentErr) return res.status(400).json({ success: false, field: consentErr.field, message: consentErr.message });

    const existingByGoogle = await dbHelper.users.findOne('googleId', pending.googleId);
    const existingByEmail = await dbHelper.users.findOne('email', pending.email);
    const completedExisting =
      (existingByGoogle && existingByGoogle.registrationCompleted !== false) ||
      (existingByEmail && existingByEmail.registrationCompleted !== false);
    if (completedExisting) {
      return res.status(409).json({ success: false, code: 'ACCOUNT_ALREADY_EXISTS', message: 'An account with this email or Google identity already exists. Please sign in instead.' });
    }
    const incompleteExisting = existingByGoogle || existingByEmail || null;

    const consumed = await dbHelper.pendingRegistrations.consume(tokenHash);
    if (!consumed) {
      return res.status(401).json({ success: false, code: 'REGISTRATION_TOKEN_USED', message: 'Invalid, expired, or already-used registration token.' });
    }

    if (auth) {
      try {
        await auth.createUser({ email: pending.email, emailVerified: true, displayName: cleanName, photoURL: finalPhoto || undefined });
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
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to check pending Google registration.' });
  }
});

router.post('/google-cancel', csrfCheck, (req, res) => {
  res.clearCookie(PENDING_REG_COOKIE, getAuthCookieClearOptions(req));
  return res.status(200).json({ success: true });
});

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

module.exports = router;
