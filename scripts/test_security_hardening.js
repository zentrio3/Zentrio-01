const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_security_hardening_12345';
process.env.FIREBASE_PROJECT_ID = '';
process.env.FIREBASE_CLIENT_EMAIL = '';
process.env.FIREBASE_PRIVATE_KEY = '';

const { JWT_SECRET, csrfInit, xssSanitizer } = require('../server/middleware/security');
const { dbHelper } = require('../server/database/db');
const authRoutes = require('../server/routes/auth');
const paymentsRoutes = require('../server/routes/payments');
const leavesRoutes = require('../server/routes/leaves');
const payrollRoutes = require('../server/routes/payroll');
const emailRoutes = require('../server/routes/email');
const usersRoutes = require('../server/routes/users');
const messagesRoutes = require('../server/routes/messages');
const uploadRoutes = require('../server/routes/upload');
const aiRoutes = require('../server/routes/ai');
const feedbackRoutes = require('../server/routes/feedback');
const projectsRoutes = require('../server/routes/projects');

const app = express();
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString();
  }
}));
app.use(cookieParser());
app.use(xssSanitizer);
app.use(csrfInit);
app.use('/api/auth', authRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/projects', projectsRoutes);

const makeSessionCookies = (user) => {
  const token = jwt.sign(
    { userId: user.id, username: user.username, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  const csrf = crypto.randomBytes(16).toString('hex');
  return {
    cookieHeader: `token=${token}; csrfToken=${csrf}`,
    csrf
  };
};

const reqJson = async (baseUrl, method, urlPath, { body, session, extraHeaders = {} } = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    Origin: 'http://localhost:3000',
    ...extraHeaders
  };
  if (session) {
    headers.Cookie = session.cookieHeader;
    headers['X-CSRF-Token'] = session.csrf;
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

async function runSecurityTests() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const adminSession = makeSessionCookies({ id: 'admin_owner', username: 'Admin Owner', email: 'admin.test@example.com', role: 'admin' });
  const workerSession = makeSessionCookies({ id: 'syedrashid_W1', username: 'Syed Rashid', email: 'syedrashid272005@gmail.com', role: 'worker' });
  const clientSession = makeSessionCookies({ id: 'client@company.com', username: 'Alex Rivers', email: 'client@company.com', role: 'client' });

  // Seed ephemeral in-memory users for this test run (default seeding was removed from db.js)
  await dbHelper.users.save('admin_owner', { id: 'admin_owner', username: 'Admin Owner', email: 'admin.test@example.com', role: 'admin', status: 'active' });
  await dbHelper.users.save('syedrashid_W1', { id: 'syedrashid_W1', username: 'Syed Rashid', email: 'syedrashid272005@gmail.com', role: 'worker', status: 'active' });
  await dbHelper.users.save('client@company.com', { id: 'client@company.com', username: 'Alex Rivers', email: 'client@company.com', role: 'client', status: 'active' });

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
    // 1. Payments RBAC
    await test('GET /api/payments rejects unauthenticated caller (401)', async () => {
      const res = await reqJson(baseUrl, 'GET', '/api/payments');
      assert.strictEqual(res.status, 401);
    });

    await test('POST /api/payments rejects non-admin client (403)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/payments', {
        session: clientSession,
        body: { amount: 9999, status: 'success' }
      });
      assert.strictEqual(res.status, 403);
    });

    await test('POST /api/payments allows admin to record a payment for confirmed project', async () => {
      await dbHelper.projects.save('PRJ-CONF-1', { id: 'PRJ-CONF-1', title: 'Confirmed App', clientId: 'client@company.com', status: 'approved', budget: 15000 });
      const res = await reqJson(baseUrl, 'POST', '/api/payments', {
        session: adminSession,
        body: { projectId: 'PRJ-CONF-1', phase: 'advance', amount: 5000, status: 'pending' }
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.payment.phase, 'advance');
      assert.strictEqual(res.data.payment.amount, 5000);

      // Unconfirmed project must be rejected
      await dbHelper.projects.save('PRJ-PEND-1', { id: 'PRJ-PEND-1', title: 'Pending App', clientId: 'client@company.com', status: 'pending', budget: 15000 });
      const rej = await reqJson(baseUrl, 'POST', '/api/payments', {
        session: adminSession,
        body: { projectId: 'PRJ-PEND-1', phase: 'advance', amount: 2000 }
      });
      assert.strictEqual(rej.status, 400);
    });

    // 2. RBAC & Ownership checks
    await test('Leaves: client blocked (403); worker scoped; admin can approve', async () => {
      await dbHelper.leaves.save('LEV-TEST-1', { id: 'LEV-TEST-1', workerId: 'syedrashid_W1', status: 'pending' });
      await dbHelper.leaves.save('LEV-TEST-2', { id: 'LEV-TEST-2', workerId: 'rishigesh_W4', status: 'pending' });

      const clientGet = await reqJson(baseUrl, 'GET', '/api/leaves', { session: clientSession });
      assert.strictEqual(clientGet.status, 403);

      const workerGet = await reqJson(baseUrl, 'GET', '/api/leaves', { session: workerSession });
      assert.strictEqual(workerGet.status, 200);
      assert.ok(workerGet.data.leaves.some((l) => l.id === 'LEV-TEST-1'), 'Worker should see own leave');
      assert.ok(workerGet.data.leaves.every((l) => l.workerId === 'syedrashid_W1'));

      const workerPut = await reqJson(baseUrl, 'PUT', '/api/leaves/LEV-TEST-1', {
        session: workerSession,
        body: { status: 'approved' }
      });
      assert.strictEqual(workerPut.status, 403);

      const adminPut = await reqJson(baseUrl, 'PUT', '/api/leaves/LEV-TEST-1', {
        session: adminSession,
        body: { status: 'approved' }
      });
      assert.strictEqual(adminPut.status, 200);
    });

    await test('Payroll: worker only sees own payslips; client blocked (403)', async () => {
      await dbHelper.payslips.save('PAY-TEST-1', { id: 'PAY-TEST-1', workerId: 'syedrashid_W1', amount: 5000 });
      await dbHelper.payslips.save('PAY-TEST-2', { id: 'PAY-TEST-2', workerId: 'rishigesh_W4', amount: 6000 });

      const clientGet = await reqJson(baseUrl, 'GET', '/api/payroll', { session: clientSession });
      assert.strictEqual(clientGet.status, 403);

      const workerGet = await reqJson(baseUrl, 'GET', '/api/payroll', { session: workerSession });
      assert.strictEqual(workerGet.status, 200);
      assert.ok(workerGet.data.payslips.some((p) => p.id === 'PAY-TEST-1'), 'Worker should see own payslip');
      assert.ok(workerGet.data.payslips.every((p) => p.workerId === 'syedrashid_W1'));
    });

    await test('Email notify: non-admin cannot send ADMIN_NOTIFICATION or ACCOUNT_APPROVED (403)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/email/notify', {
        session: clientSession,
        body: { type: 'ACCOUNT_APPROVED', to: 'victim@example.com' }
      });
      assert.strictEqual(res.status, 403);
    });

    await test('Users GET: non-admin does not receive other clients or sensitive fields', async () => {
      const res = await reqJson(baseUrl, 'GET', '/api/users', { session: clientSession });
      assert.strictEqual(res.status, 200);
      const nonSelf = res.data.users.filter((u) => u.email !== 'client@company.com');
      assert.ok(nonSelf.every((u) => u.role !== 'client' && u.mobile === undefined));
    });

    await test('Messages: client scoped and POST binds senderId to caller', async () => {
      await dbHelper.messages.save('MSG-PRIVATE-1', { id: 'MSG-PRIVATE-1', senderId: 'admin_owner', recipientId: 'syedrashid_W1', content: 'secret' });
      const clientGet = await reqJson(baseUrl, 'GET', '/api/messages', { session: clientSession });
      assert.strictEqual(clientGet.status, 200);
      assert.ok(!clientGet.data.messages.some((m) => m.id === 'MSG-PRIVATE-1'));

      const postRes = await reqJson(baseUrl, 'POST', '/api/messages', {
        session: clientSession,
        body: { senderId: 'admin_owner', recipientId: 'admin_owner', content: 'hello' }
      });
      assert.strictEqual(postRes.status, 200);
      assert.strictEqual(postRes.data.message.senderId, 'client@company.com');
    });

    // 3. Static OTP bypass removed
    await test('Static mobile OTP 4012 bypass is rejected (400)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/auth/verify-mobile-otp', {
        body: { mobile: '+919999999999', otp: '4012' }
      });
      assert.strictEqual(res.status, 400);
    });

    // 4. Upload blocks .html and .svg
    await test('Upload rejects .html and .svg files (400)', async () => {
      for (const filename of ['xss.html', 'xss.svg']) {
        const form = new FormData();
        form.append('file', new Blob(['<svg onload=alert(1)>'], { type: 'text/html' }), filename);
        const res = await fetch(`${baseUrl}/api/upload`, {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:3000',
            Cookie: clientSession.cookieHeader,
            'X-CSRF-Token': clientSession.csrf
          },
          body: form
        });
        assert.strictEqual(res.status, 400, `Expected 400 for ${filename}`);
      }
    });

    // 5. AI endpoints require authentication & role authorization
    await test('AI /ask rejects unauthenticated caller (401)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/ai/ask', { body: { prompt: 'hello' } });
      assert.strictEqual(res.status, 401);
    });

    await test('AI /zenora-generate rejects client role (403)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/ai/zenora-generate', {
        session: clientSession,
        body: { title: 'Test task' }
      });
      assert.strictEqual(res.status, 403);
    });

    // 6. Nested XSS sanitization
    await test('XSS sanitizer strips script tags in nested objects and arrays while keeping password', async () => {
      const mockReq = {
        body: {
          password: 'P@ss<123>',
          nested: { evil: '<script>alert(1)</script>safe', arr: ['<img onerror="alert(1)">'] }
        },
        query: {}
      };
      await new Promise((resolve) => xssSanitizer(mockReq, {}, resolve));
      assert.strictEqual(mockReq.body.password, 'P@ss<123>');
      assert.strictEqual(mockReq.body.nested.evil, 'safe');
      assert.ok(!mockReq.body.nested.arr[0].includes('onerror='));
    });

    // 7. Regression tests for newly patched security bugs
    await test('Feedback GET strips email for unauthenticated users', async () => {
      await dbHelper.feedbacks.save('FB-SEC-1', { id: 'FB-SEC-1', name: 'Alice', email: 'alice@secret.test', rating: 5, comment: 'Great', createdAt: new Date().toISOString() });
      const pub = await reqJson(baseUrl, 'GET', '/api/feedback');
      assert.strictEqual(pub.status, 200);
      const entry = pub.data.feedbacks.find((f) => f.id === 'FB-SEC-1');
      assert.ok(entry);
      assert.strictEqual(entry.email, undefined);

      const adm = await reqJson(baseUrl, 'GET', '/api/feedback', { session: adminSession });
      assert.strictEqual(adm.status, 200);
      assert.strictEqual(adm.data.feedbacks.find((f) => f.id === 'FB-SEC-1').email, 'alice@secret.test');
    });

    await test('Email notify blocks non-admin sending to another user email (403)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/email/notify', {
        session: clientSession,
        body: { type: 'WELCOME_EMAIL', to: 'someone.else@example.com' }
      });
      assert.strictEqual(res.status, 403);
    });

    await test('Messages: worker cannot read private client-admin message or start meeting (403)', async () => {
      await dbHelper.messages.save('MSG-CLIENT-ADMIN', { id: 'MSG-CLIENT-ADMIN', senderId: 'client@company.com', recipientId: 'admin_owner', content: 'private billing' });
      const workerGet = await reqJson(baseUrl, 'GET', '/api/messages', { session: workerSession });
      assert.strictEqual(workerGet.status, 200);
      assert.ok(!workerGet.data.messages.some((m) => m.id === 'MSG-CLIENT-ADMIN'));

      const workerMeet = await reqJson(baseUrl, 'POST', '/api/messages/meeting/start', {
        session: workerSession,
        body: { platform: 'google', url: 'https://meet.google.com/abc-defg-hij' }
      });
      assert.strictEqual(workerMeet.status, 403);

      const badUrlMeet = await reqJson(baseUrl, 'POST', '/api/messages/meeting/start', {
        session: adminSession,
        body: { platform: 'google', url: 'javascript:alert(1)' }
      });
      assert.strictEqual(badUrlMeet.status, 400);
    });

    await test('Projects POST/PUT block mass assignment & silently reject too-low budget', async () => {
      const low = await reqJson(baseUrl, 'POST', '/api/projects', {
        session: clientSession,
        body: { title: 'Low Budget', category: 'Web Application', criticality: 'high', expectedAmount: 100 }
      });
      assert.strictEqual(low.status, 400);
      assert.strictEqual(low.data.code, 'BUDGET_BELOW_THRESHOLD');
      assert.ok(!/\d{4,}/.test(low.data.message), 'Error must not disclose numeric minimum threshold');

      const created = await reqJson(baseUrl, 'POST', '/api/projects', {
        session: clientSession,
        body: { title: 'Test Scope', category: 'Web Application', criticality: 'standard', expectedAmount: 15000, status: 'completed', progress: 100, clientId: 'admin_owner' }
      });
      assert.strictEqual(created.status, 200);
      assert.strictEqual(created.data.project.status, 'pending');
      assert.strictEqual(created.data.project.progress, 0);
      assert.strictEqual(created.data.project.clientId, 'client@company.com');

      const updated = await reqJson(baseUrl, 'PUT', `/api/projects/${created.data.project.id}`, {
        session: clientSession,
        body: { progress: 99, clientDeliveryEnabled: false, title: 'Updated Scope' }
      });
      assert.strictEqual(updated.status, 200);
      assert.strictEqual(updated.data.project.progress, 0);
      assert.strictEqual(updated.data.project.clientDeliveryEnabled, true);
      assert.strictEqual(updated.data.project.title, 'Updated Scope');
    });

    await test('Workers POST enforces password policy (rejects weak/missing password)', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/users/workers', {
        session: adminSession,
        body: { id: 'weak_W9', username: 'Weak User', email: 'weak.w9@example.com' }
      });
      assert.strictEqual(res.status, 400);
    });

    await test('Upload rejects HTML payload disguised as .png (magic bytes)', async () => {
      const form = new FormData();
      form.append('file', new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }), 'fake.png');
      const res = await fetch(`${baseUrl}/api/upload`, {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: clientSession.cookieHeader,
          'X-CSRF-Token': clientSession.csrf
        },
        body: form
      });
      assert.strictEqual(res.status, 400);
    });

    await test('Logout revokes JWT sid server-side', async () => {
      const sid = crypto.randomUUID();
      const token = jwt.sign(
        { userId: 'client@company.com', username: 'Alex Rivers', email: 'client@company.com', role: 'client', sid },
        JWT_SECRET,
        { expiresIn: '1h' }
      );
      const csrf = crypto.randomBytes(16).toString('hex');
      const sidSession = { cookieHeader: `token=${token}; csrfToken=${csrf}`, csrf };

      const before = await reqJson(baseUrl, 'GET', '/api/auth/me', { session: sidSession });
      assert.strictEqual(before.status, 200);

      const out = await reqJson(baseUrl, 'POST', '/api/auth/logout', { session: sidSession });
      assert.strictEqual(out.status, 200);

      const after = await reqJson(baseUrl, 'GET', '/api/auth/me', { session: sidSession });
      assert.strictEqual(after.status, 401);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSecurity Hardening Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

runSecurityTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
