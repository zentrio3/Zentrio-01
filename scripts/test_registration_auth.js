const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const { OAuth2Client } = require('google-auth-library');

process.env.NODE_ENV = 'test';
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.JWT_SECRET = 'test_jwt_secret_for_registration_suite';
// Ensure local offline mode during automated test (empty strings prevent dotenv from overwriting)
process.env.FIREBASE_PROJECT_ID = '';
process.env.FIREBASE_CLIENT_EMAIL = '';
process.env.FIREBASE_PRIVATE_KEY = '';

const BACKUP_DIR = path.resolve(__dirname, '../database/backups');
const FILES_TO_RESTORE = [
  'users_db_backup.json',
  'pending_registrations_db_backup.json',
  'consents_db_backup.json',
  'audit_logs.json',
];

const snapshots = new Map();
for (const file of FILES_TO_RESTORE) {
  const fullPath = path.join(BACKUP_DIR, file);
  snapshots.set(fullPath, fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : null);
}

const restoreSnapshots = () => {
  for (const [fullPath, content] of snapshots.entries()) {
    try {
      if (content === null) {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } else {
        fs.writeFileSync(fullPath, content, 'utf8');
      }
    } catch {
      // Ignore if sandboxed/read-only filesystem prevented writes
    }
  }
};

// Mock external notification services so tests are offline & deterministic
const emailService = require('../server/services/emailService');
emailService.sendWelcomeEmail = async () => ({ success: true });
emailService.sendAdminNotification = async () => ({ success: true });

// Mock Google OAuth2Client.verifyIdToken
const TEST_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const MOCK_GOOGLE_TOKENS = {
  'header.newuser.sig': {
    sub: 'google-sub-new-9991',
    email: 'new.google.user@example.com',
    email_verified: true,
    name: 'New Google User',
    picture: 'https://example.com/avatar-new.png',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.abandoned.sig': {
    sub: 'google-sub-abandon-9992',
    email: 'abandoned.google.user@example.com',
    email_verified: true,
    name: 'Abandoned Google User',
    picture: 'https://example.com/avatar-abandon.png',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.unknown.sig': {
    sub: 'google-sub-unknown-9993',
    email: 'unknown.google.user@example.com',
    email_verified: true,
    name: 'Unknown Google User',
    picture: 'https://example.com/avatar-unknown.png',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.admin.sig': {
    sub: 'google-sub-admin-0001',
    email: 'admin.test@example.com',
    email_verified: true,
    name: 'Admin Owner',
    picture: '',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.w1admin.sig': {
    sub: 'google-sub-w1-syed',
    email: 'syedrashid272005@gmail.com',
    email_verified: true,
    name: 'Syed Rashid S',
    picture: '',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.w2admin.sig': {
    sub: 'google-sub-w2-pushpa',
    email: 'pushparajforyou6@gmail.com',
    email_verified: true,
    name: 'Pushparaj B',
    picture: '',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.w3admin.sig': {
    sub: 'google-sub-w3-gowri',
    email: 'gxwr143@gmail.com',
    email_verified: true,
    name: 'Gowri Sankar V S',
    picture: '',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  'header.w4admin.sig': {
    sub: 'google-sub-w4-rishi',
    email: 'rishigeshkrishnasamy412@gmail.com',
    email_verified: true,
    name: 'Rishigesh K',
    picture: '',
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
};

OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => {
  const payload = MOCK_GOOGLE_TOKENS[idToken];
  if (!payload) {
    throw new Error('Invalid token signature');
  }
  return {
    getPayload: () => payload,
  };
};

const { dbHelper } = require('../server/database/db');
const { csrfInit, xssSanitizer } = require('../server/middleware/security');
const authRoutes = require('../server/routes/auth');

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(xssSanitizer);
app.use(csrfInit);
app.use('/api/auth', authRoutes);

const request = async (baseUrl, method, urlPath, { body, cookies = [] } = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    Origin: 'http://localhost:3000',
  };
  if (cookies.length > 0) {
    headers.Cookie = cookies.join('; ');
    const csrfCookie = cookies.find((c) => c.startsWith('csrfToken='));
    if (csrfCookie) {
      headers['X-CSRF-Token'] = csrfCookie.split('=')[1];
    }
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookies };
};

const extractCookiePairs = (setCookies) =>
  setCookies.map((raw) => raw.split(';')[0]).filter(Boolean);

async function runTests() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // Seed ephemeral admin user for test 16a (default seeding was removed from db.js)
  await dbHelper.users.save('admin_owner', {
    id: 'admin_owner',
    username: 'Admin Owner',
    email: 'admin.test@example.com',
    role: 'admin',
    status: 'active',
  });

  const results = [];
  const test = async (name, fn) => {
    try {
      await fn();
      results.push({ name, passed: true });
      console.log(`✅ PASS: ${name}`);
    } catch (err) {
      results.push({ name, passed: false, error: err.message });
      console.error(`❌ FAIL: ${name} -> ${err.message}`);
    }
  };

  try {
    const manualEmail = `manual.test.${Date.now()}@example.com`;
    let manualCookies = [];

    await test('2. Manual registration without accepting terms fails', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/register', {
        body: {
          name: 'Test User',
          email: manualEmail,
          mobile: '+91 9876543210',
          password: 'Password123',
          confirmPassword: 'Password123',
          accountType: 'individual',
          termsAccepted: false,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.field, 'termsAccepted');
      assert.strictEqual(await dbHelper.users.findOne('email', manualEmail), null);
    });

    await test('3. Manual registration without privacy acknowledgement fails', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/register', {
        body: {
          name: 'Test User',
          email: manualEmail,
          mobile: '+91 9876543210',
          password: 'Password123',
          confirmPassword: 'Password123',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: false,
        },
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.field, 'privacyAcknowledged');
      assert.strictEqual(await dbHelper.users.findOne('email', manualEmail), null);
    });

    await test('12a. Manual registration with missing phone number fails', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/register', {
        body: {
          name: 'Test User',
          email: manualEmail,
          mobile: '',
          password: 'Password123',
          confirmPassword: 'Password123',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.field, 'mobile');
    });

    await test('1 & 16b. Manual registration with all required fields succeeds and enforces client role', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/register', {
        body: {
          name: 'Manual Client',
          email: manualEmail,
          mobile: '+91 9876543210',
          password: 'Password123',
          confirmPassword: 'Password123',
          accountType: 'organization',
          organization: 'Test Org LLC',
          role: 'admin', // Attempted privilege escalation must be ignored
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.user.role, 'client');
      assert.strictEqual(res.data.user.organization, 'Test Org LLC');
      assert.ok(res.data.user.termsConsent?.accepted);
      assert.ok(res.data.user.privacyAcknowledgement?.acknowledged);

      manualCookies = extractCookiePairs(res.setCookies);
      assert.ok(manualCookies.some((c) => c.startsWith('token=')), 'Expected httpOnly token cookie');

      const consents = await dbHelper.consents.findByUserId(manualEmail);
      assert.strictEqual(consents.length, 2);
    });

    await test('14. Session creation after successful registration (/api/auth/me)', async () => {
      const res = await request(baseUrl, 'GET', '/api/auth/me', { cookies: manualCookies });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.user.email, manualEmail);
    });

    await test('4. Duplicate email registration is rejected (409)', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/register', {
        body: {
          name: 'Manual Client Dup',
          email: manualEmail,
          mobile: '+91 9876543210',
          password: 'Password123',
          confirmPassword: 'Password123',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.field, 'email');
    });

    await test('15. Existing email/password login works and rejects wrong password', async () => {
      const res1 = await request(baseUrl, 'POST', '/api/auth/login', {
        body: { email: manualEmail, password: 'Password123', role: 'client' },
      });
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res1.data.user.email, manualEmail);

      const resBad = await request(baseUrl, 'POST', '/api/auth/login', {
        body: { email: manualEmail, password: 'WrongPassword123', role: 'client' },
      });
      assert.strictEqual(resBad.status, 400);
    });

    await test('8. Google Sign-In with unknown account returns 404 and does not auto-create', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.unknown.sig', mode: 'signin' },
      });
      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.data.code, 'ACCOUNT_NOT_FOUND');
      assert.strictEqual(res.data.message, 'No account found. Please sign up first.');
      assert.strictEqual(await dbHelper.users.findOne('email', 'unknown.google.user@example.com'), null);
    });

    await test('9. Google registration abandoned before final confirmation creates NO user', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.abandoned.sig', mode: 'signup' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.requiresRegistration, true);
      assert.ok(res.data.registrationToken);
      assert.strictEqual(await dbHelper.users.findOne('email', 'abandoned.google.user@example.com'), null);
    });

    let googleRegToken = '';
    await test('5a. Google Sign-Up with new account initiates temporary registration without creating user', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.newuser.sig', mode: 'signup' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.requiresRegistration, true);
      assert.strictEqual(res.data.prefill.email, 'new.google.user@example.com');
      assert.strictEqual(res.data.prefill.name, 'New Google User');
      assert.ok(res.data.registrationToken);
      googleRegToken = res.data.registrationToken;
      assert.strictEqual(await dbHelper.users.findOne('email', 'new.google.user@example.com'), null);
    });

    await test('12b. Google onboard with missing phone number fails and keeps user uncreated', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google-onboard', {
        body: {
          registrationToken: googleRegToken,
          name: 'New Google User',
          mobile: '',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.field, 'mobile');
      assert.strictEqual(await dbHelper.users.findOne('email', 'new.google.user@example.com'), null);
    });

    await test('5b. Google onboard with valid details and consent creates user & session', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google-onboard', {
        body: {
          registrationToken: googleRegToken,
          name: 'New Google User',
          mobile: '+1 555 234 5678',
          accountType: 'individual',
          country: 'United States',
          role: 'admin', // Must be ignored
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.user.email, 'new.google.user@example.com');
      assert.strictEqual(res.data.user.provider, 'google');
      assert.strictEqual(res.data.user.role, 'client');
      const cookies = extractCookiePairs(res.setCookies);
      assert.ok(cookies.some((c) => c.startsWith('token=')));
    });

    await test('11. Reuse of single-use registration token is rejected (401)', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google-onboard', {
        body: {
          registrationToken: googleRegToken,
          name: 'New Google User',
          mobile: '+1 555 234 5678',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.data.code, 'REGISTRATION_TOKEN_USED');
    });

    await test('10. Invalid or expired temporary registration token is rejected (401)', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google-onboard', {
        body: {
          registrationToken: 'totally_invalid_token_12345',
          name: 'Fake User',
          mobile: '+1 555 234 5678',
          accountType: 'individual',
          termsAccepted: true,
          privacyAcknowledged: true,
        },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.data.code, 'INVALID_REGISTRATION_TOKEN');
    });

    await test('6. Google Sign-Up with existing account signs in without creating duplicate', async () => {
      const beforeCount = (await dbHelper.users.getAll()).length;
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.newuser.sig', mode: 'signup' },
      });
      const afterCount = (await dbHelper.users.getAll()).length;
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.requiresRegistration, false);
      assert.strictEqual(res.data.isNewUser, false);
      assert.strictEqual(afterCount, beforeCount);
    });

    await test('7. Google Sign-In with existing account succeeds and issues session', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.newuser.sig', mode: 'signin' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.action, 'signed_in');
      const cookies = extractCookiePairs(res.setCookies);
      assert.ok(cookies.some((c) => c.startsWith('token=')));
    });

    await test('13. Invalid Google ID token is rejected (400 malformed, 401 bad signature)', async () => {
      const malformed = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'not-a-jwt', mode: 'signin' },
      });
      assert.strictEqual(malformed.status, 400);
      assert.strictEqual(malformed.data.code, 'INVALID_TOKEN_FORMAT');

      const badSig = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'a.b.c', mode: 'signin' },
      });
      assert.strictEqual(badSig.status, 401);
      assert.strictEqual(badSig.data.code, 'INVALID_SIGNATURE');
    });

    await test('16a. Existing admin user cannot authenticate via client Google flow (403)', async () => {
      const res = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.admin.sig', mode: 'signin' },
      });
      assert.strictEqual(res.status, 403);
    });

    await test('17. Allowlisted W1–W4 Google emails sign directly into Admin Portal (and reject non-allowlisted admin Google)', async () => {
      const cases = [
        ['header.w1admin.sig', 'W1', 'syedrashid_W1'],
        ['header.w2admin.sig', 'W2', 'pushparaj_W2'],
        ['header.w3admin.sig', 'W3', 'gowrisankar_W3'],
        ['header.w4admin.sig', 'W4', 'rishigesh_W4'],
      ];
      for (const [cred, desig, expectedId] of cases) {
        const res = await request(baseUrl, 'POST', '/api/auth/google', {
          body: { credential: cred, mode: 'auto', role: 'admin' },
        });
        assert.strictEqual(res.status, 200, `Expected 200 for ${desig}`);
        assert.strictEqual(res.data.action, 'signed_in');
        assert.strictEqual(res.data.user.role, 'admin');
        assert.strictEqual(res.data.user.workerDesignation, desig);
        assert.strictEqual(res.data.user.id, expectedId);
      }
      const blocked = await request(baseUrl, 'POST', '/api/auth/google', {
        body: { credential: 'header.unknown.sig', mode: 'auto', role: 'admin' },
      });
      assert.strictEqual(blocked.status, 403);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    restoreSnapshots();
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

runTests().catch((err) => {
  console.error(err);
  restoreSnapshots();
  process.exit(1);
});
