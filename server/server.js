require('dotenv').config(); // Trigger sync reboot
const express = require('express');
const path = require('path');
const fs = require('fs');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { xssSanitizer, csrfInit, corsMiddleware, authenticate } = require('./middleware/security');
const { initializeFirestoreSync, db } = require('./database/db');

// Interop Helper to extract Express Router whether bundled as CJS or ESM
const getRouter = (mod) => {
  if (typeof mod === 'function') return mod;

  if (mod && typeof mod.default === 'function') {
    return mod.default;
  }

  if (
    mod &&
    mod.default &&
    typeof mod.default.default === 'function'
  ) {
    return mod.default.default;
  }

  return mod;
};

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 3000;
const isServerless = Boolean(
  process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
);

// Trust first reverse proxy hop (Vercel/Netlify/NGINX) for accurate req.ip and req.secure
app.set('trust proxy', 1);

// Seed Firestore on startup if empty (non-serverless only; serverless queries Firestore directly)
if (!isServerless) {
  initializeFirestoreSync().catch(err => {
    console.error('❌ Failed to run initial Firestore check:', err.message);
  });
}

// Production HTTPS enforcement (handles multi-hop proxy headers & prevents Host header injection)
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (rawProto && rawProto !== 'https') {
      let safeHost = '';
      if (process.env.APP_URL) {
        try { safeHost = new URL(process.env.APP_URL).host; } catch {}
      }
      if (!safeHost) {
        const candidate = String(req.headers.host || '').trim();
        if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(candidate)) {
          safeHost = candidate;
        }
      }
      if (safeHost) {
        return res.redirect(308, `https://${safeHost}${req.originalUrl || req.url}`);
      }
    }
  }
  next();
});

// Global SEO & Security Response Headers
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'index, follow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  next();
});

// Secure HTTP Headers (Helmet with tailored Content Security Policy)
app.use(helmet({
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        "'wasm-unsafe-eval'",
        'blob:',
        'https://accounts.google.com',
        'https://apis.google.com',
        'https://www.gstatic.com',
        'https://www.googletagmanager.com'
      ],
      workerSrc: [
        "'self'",
        'blob:'
      ],
      styleSrc: [
        "'self'",
        "'unsafe-inline'",
        'https://fonts.googleapis.com',
        'https://accounts.google.com'
      ],
      fontSrc: [
        "'self'",
        'data:',
        'https://fonts.gstatic.com'
      ],
      imgSrc: [
        "'self'",
        'data:',
        'blob:',
        'https:'
      ],
      mediaSrc: [
        "'self'",
        'blob:',
        'data:'
      ],
      connectSrc: [
        "'self'",
        'blob:',
        'data:',
        'https://accounts.google.com',
        'https://oauth2.googleapis.com',
        'https://*.googleapis.com',
        'https://www.googletagmanager.com',
        'https://*.google-analytics.com',
        'https://*.analytics.google.com',
        'https://*.firebaseio.com',
        'https://*.firebaseapp.com'
      ],
      frameSrc: [
        "'self'",
        'https://accounts.google.com',
        'https://*.firebaseapp.com'
      ],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
}));

// CORS & Origin Validation (credentials enabled, restricted origins)
app.use('/api', corsMiddleware);
app.use('/admin', corsMiddleware);

// API endpoints Rate Limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many operations. Please wait a short while and try again.' }
});
app.use('/api/', apiLimiter);

// Parse JSON request payloads and capture rawBody buffer for signatures verify checks
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString();
  }
}));

app.use(cookieParser());
app.use((req, res, next) => {
  console.log(`📡 [${req.method}] ${req.url} | HasTokenCookie: ${!!(req.cookies && req.cookies.token)}`);
  next();
});
app.use(xssSanitizer);
app.use(csrfInit);

// Static Files - serve unified Astro + React build (apps/web/dist) and protected uploads
const cacheControlOptions = {
  maxAge: '1d',
  etag: true,
  lastModified: true
};
const webDistDir = path.join(__dirname, '..', 'apps', 'web', 'dist');
const uploadsDir = isServerless
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, 'uploads');

// Protected upload delivery: matches Vercel /tmp/uploads path, checks owner/admin/project ACLs, forces attachment on non-images
app.get('/uploads/:filename', authenticate, async (req, res) => {
  try {
    const safeName = path.basename(String(req.params.filename || ''));
    if (!safeName || safeName !== req.params.filename) {
      return res.status(400).json({ success: false, message: 'Invalid filename.' });
    }
    const filePath = path.join(uploadsDir, safeName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }

    const { isAdminUser, matchesWorkerIdentity } = require('./middleware/security');
    const { dbHelper } = require('./database/db');
    if (!isAdminUser(req.user)) {
      const targetUrl = `/uploads/${safeName}`;
      const callerId = String(req.user.id || '').toLowerCase();
      const callerEmail = String(req.user.email || '').toLowerCase();
      const [users, projects, deliveries, quotations] = await Promise.all([
        dbHelper.users.find(),
        dbHelper.projects.find(),
        dbHelper.deliveries.find(),
        dbHelper.quotations.find()
      ]);

      const isAvatarFile = safeName.startsWith('avatar-') && users.some((u) => {
        const isSelf = String(u.id || '').toLowerCase() === callerId || String(u.email || '').toLowerCase() === callerEmail;
        return u.photoURL === targetUrl || u.avatar === targetUrl || isSelf && u.profilePicture === targetUrl;
      });
      const inOwnProject = projects.some((p) => {
        const hasFile =
          (p.deliverables || []).some((d) => d?.url === targetUrl && (!d.deliveryId || d.approved !== false)) ||
          (p.referenceFiles || []).some((f) => f?.url === targetUrl);
        if (!hasFile) return false;
        const isClient = String(p.clientId || '').toLowerCase() === callerEmail || String(p.clientId || '').toLowerCase() === callerId;
        const isWorker = matchesWorkerIdentity(p.assignedWorkerId, req.user);
        return isClient || isWorker;
      });
      const inOwnDelivery = deliveries.some((d) => {
        const hasFile = (d.files || []).some((f) => f?.url === targetUrl);
        if (!hasFile) return false;
        return matchesWorkerIdentity(d.workerId, req.user);
      });
      const inOwnQuotation = quotations.some((q) => {
        const hasFile = (q.attachments || []).some((f) => f?.url === targetUrl);
        if (!hasFile) return false;
        return String(q.userId || '').toLowerCase() === callerId ||
               String(q.clientId || '').toLowerCase() === callerEmail ||
               String(q.clientId || '').toLowerCase() === callerId;
      });

      if (!isAvatarFile && !inOwnProject && !inOwnDelivery && !inOwnQuotation) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
    }

    const ext = path.extname(safeName).toLowerCase();
    const inlineImageExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
    if (!inlineImageExts.has(ext)) {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Unable to retrieve file.' });
  }
});

app.use('/_astro', express.static(path.join(webDistDir, '_astro'), { ...cacheControlOptions, maxAge: '7d', immutable: true }));
app.use(express.static(webDistDir, {
  ...cacheControlOptions,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.endsWith('sw.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
    } else if (filePath.endsWith('version.json')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (filePath.endsWith('.webmanifest')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.endsWith('browserconfig.xml')) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
  }
}));


// Explicit Top-Level Route Imports using getRouter for CJS/ESM interop
const authRoutes = getRouter(require('./routes/auth'));
const projectsRoutes = getRouter(require('./routes/projects'));
const paymentsRoutes = getRouter(require('./routes/payments'));
const messagesRoutes = getRouter(require('./routes/messages'));
const emailRoutes = getRouter(require('./routes/email'));
const chatRoutes = getRouter(require('./routes/chat'));
const contactRoutes = getRouter(require('./routes/contact'));
const feedbackRoutes = getRouter(require('./routes/feedback'));
const usersRoutes = getRouter(require('./routes/users'));
const tasksRoutes = getRouter(require('./routes/tasks'));
const deliveriesRoutes = getRouter(require('./routes/deliveries'));
const notificationsRoutes = getRouter(require('./routes/notifications'));
const leavesRoutes = getRouter(require('./routes/leaves'));
const payrollRoutes = getRouter(require('./routes/payroll'));
const aiRoutes = getRouter(require('./routes/ai'));
const uploadRoutes = getRouter(require('./routes/upload'));
const subscribeRoutes = getRouter(require('./routes/subscribe'));
const adminApiRoutes = getRouter(require('./routes/admin_api'));
const quotationsRoutes = getRouter(require('./routes/quotations'));

// Ensure API responses are never cached by browsers or intermediate proxies
const noStoreApi = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  next();
};
app.use('/api', noStoreApi);

// Authenticated Server-Sent Events stream for instant cross-tab/cross-device updates
const realtime = require('./services/realtime');
app.get('/api/events', authenticate, realtime.subscribe);

// Mount API Routers
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/assignments', tasksRoutes);
app.use('/api/deliveries', deliveriesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/quotations', quotationsRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/payroll', payrollRoutes);

// SEO Dynamic Endpoints
const seoService = require('./services/seoService');

app.get('/sitemap.xml', (req, res) => {
  res.header('Content-Type', 'application/xml');
  res.send(seoService.generateSitemap());
});

app.get('/robots.txt', (req, res) => {
  res.header('Content-Type', 'text/plain');
  res.send(seoService.generateRobotsTxt());
});

// Production Health Check & Monitoring Endpoints
app.get(['/health', '/api/health'], (req, res) => {
  const { db } = require('./database/db');
  res.status(200).json({
    status: 'OK',
    app: 'Zentrio Platform',
    version: '2.0.0',
    environment: process.env.NODE_ENV || 'development',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      firestore: !!db,
      mode: db ? 'Firebase Firestore (Cloud)' : 'Local JSON Storage (Fallback)'
    }
  });
});


app.use('/api/ai', aiRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/subscribe', subscribeRoutes);
app.use('/api/admin', adminApiRoutes);

// Unified Astro Page & SPA Routing
const sendWebPage = (res, relPath) => {
  const fullPath = path.join(webDistDir, relPath);
  if (fs.existsSync(fullPath)) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    return res.sendFile(fullPath);
  }
  return res.status(404).send('Frontend build not found. Run `npm run build`.');
};

app.get('/', (req, res) => sendWebPage(res, 'index.html'));
app.get('/projects', (req, res) => sendWebPage(res, 'projects/index.html'));
app.get('/feedback', (req, res) => sendWebPage(res, 'feedback/index.html'));
app.get('/pricing', (req, res) => sendWebPage(res, 'pricing/index.html'));
app.get('/contact', (req, res) => sendWebPage(res, 'contact/index.html'));
app.get(['/privacy', '/privacy.html', '/privacy-policy', '/privacy-policy.html'], (req, res) => sendWebPage(res, 'privacy/index.html'));
app.get(['/terms', '/terms.html', '/terms-of-service', '/terms-of-service.html'], (req, res) => sendWebPage(res, 'terms/index.html'));
app.get(['/refund-policy', '/refund-policy.html'], (req, res) => sendWebPage(res, 'refund-policy/index.html'));

// Portal & Workspace entry points served by unified Astro + React Islands
app.get(['/login', '/register', '/signup', '/client-login', '/worker-login', '/admin-login', '/client-register', '/google-register', '/portal-selector', '/reset-password', '/verify-email', '/portal*'], (req, res) => {
  return sendWebPage(res, 'portal/index.html');
});

app.get(['/admin*', '/client*', '/worker*'], (req, res) => {
  return sendWebPage(res, 'admin/index.html');
});



// Explicit API 404 JSON Fallback
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// Explicit 404 fallback for unknown routes
app.get('*', (req, res) => {
  const notFoundPage = path.join(webDistDir, '404.html');
  if (fs.existsSync(notFoundPage)) {
    return res.status(404).sendFile(notFoundPage);
  }
  return res.status(404).send('Not Found');
});

const redactSensitiveBody = (body) => {
  if (!body || typeof body !== 'object') return body;
  const sensitiveKeys = new Set(['password', 'confirmPassword', 'credential', 'idToken', 'token', 'secret', 'clientSecret']);
  const safe = {};
  for (const [k, v] of Object.entries(body)) {
    safe[k] = sensitiveKeys.has(k) ? '[REDACTED]' : v;
  }
  return safe;
};

// Centralized Error Handling Middleware
app.use((err, req, res, next) => {
  console.error(`❌ [RUNTIME ERROR] ${req.method} ${req.path}
  Stack Trace: ${err.stack || err}
  Query: ${JSON.stringify(req.query)}
  Body: ${JSON.stringify(redactSensitiveBody(req.body))}`);

  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' 
      ? 'Internal server error occurred.' 
      : err.message || 'Unknown error'
  });
});

if (!isServerless && process.env.NODE_ENV !== 'test') {
  const cluster = require('cluster');
  const os = require('os');

  if (process.env.CLUSTER_MODE === 'true' && !db) {
    console.warn('⚠️ [Cluster Mode] Disabled because Firestore is not configured; local JSON fallback requires a single process.');
  }
  if (process.env.CLUSTER_MODE === 'true' && db && cluster.isPrimary) {
    const numCPUs = os.cpus().length;
    console.log(`🚀 [Cluster Mode] Master process PID ${process.pid} is running. Forking ${numCPUs} worker cores...`);
    for (let i = 0; i < numCPUs; i++) {
      cluster.fork();
    }
    cluster.on('exit', (worker, code, signal) => {
      console.warn(`⚠️ Worker ${worker.process.pid} died. Forking replacement worker...`);
      cluster.fork();
    });
  } else {
    const startServer = (portToUse) => {
      const currentPort = Number(portToUse);
      const server = app.listen(currentPort, '0.0.0.0', () => {
        console.log(`🔥 Zentrio Server running on http://localhost:${currentPort} (PID: ${process.pid})`);
      });
      server.keepAliveTimeout = 65000;
      server.headersTimeout = 66000;
      server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`⚠️ Port ${currentPort} is in use. Retrying on port ${currentPort + 1}...`);
          startServer(currentPort + 1);
        } else {
          console.error('❌ Server error:', err);
        }
      });
    };
    startServer(PORT);
  }
}

module.exports = app;
