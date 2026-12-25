const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { dbHelper, bucket } = require('../database/db');
const { authenticate, requireRole, isAdminUser, isSafeHttpUrl, csrfCheck } = require('../middleware/security');
const cloudinary = require('../services/cloudinaryService');
const { notifyUserAndPush } = require('../services/pushService');

const PAYMENT_PHASES = new Set(['advance', 'remaining', 'per_change', 'maintenance']);
const ADVANCE_PERCENT = 40;
const CONFIRMED_PROJECT_STATUSES = new Set([
  'approved',
  'assigned',
  'in_progress',
  'development',
  'testing',
  'review',
  'completed',
  'delivered'
]);

const PHASE_LABELS = {
  advance: 'Advance (40%)',
  remaining: 'Remaining Balance',
  per_change: 'Per Change (Optional)',
  maintenance: 'Maintenance (Optional)'
};

const uploadsDir = process.env.VERCEL
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, '..', 'uploads');
try {
  fs.mkdirSync(uploadsDir, { recursive: true });
} catch {}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (!IMAGE_EXTS.has(ext) || !mime.startsWith('image/')) {
      return cb(new Error('Only PNG, JPG, or WEBP images are allowed (max 8 MB).'));
    }
    return cb(null, true);
  }
});

const validateImageMagicBytes = (ext, buf) => {
  if (!buf || buf.length < 12) return false;
  if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === '.webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return false;
};

const storePaymentImage = async (file, folder, prefix) => {
  const ext = path.extname(file.originalname || '.png').toLowerCase();
  if (!validateImageMagicBytes(ext, file.buffer)) {
    const err = new Error('Invalid image file content.');
    err.status = 400;
    throw err;
  }
  const safeName = `${prefix}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}${ext}`;
  const mimeType = file.mimetype || 'image/png';

  // 1. Primary: Cloudinary
  if (cloudinary.isConfigured()) {
    try {
      const up = await cloudinary.uploadBuffer(file.buffer, {
        filename: safeName,
        mimeType,
        folder,
        resourceType: 'image'
      });
      if (up?.url) {
        return { url: up.url, fileName: path.basename(file.originalname || safeName).slice(0, 80), storageProvider: 'cloudinary' };
      }
    } catch (cloudErr) {
      console.warn('⚠️ Cloudinary payment image upload failed, falling back:', cloudErr.message);
    }
  }

  // 2. Fallback: Firebase Storage
  if (bucket) {
    try {
      const fbFile = bucket.file(`${folder}/${safeName}`);
      await fbFile.save(file.buffer, { metadata: { contentType: mimeType } });
      const [signedUrl] = await fbFile.getSignedUrl({
        action: 'read',
        expires: Date.now() + 365 * 24 * 60 * 60 * 1000
      });
      return { url: signedUrl, fileName: path.basename(file.originalname || safeName).slice(0, 80), storageProvider: 'firebase' };
    } catch {}
  }

  // 3. Fallback: Local uploads dir
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, safeName), file.buffer);
  return { url: `/uploads/${safeName}`, fileName: path.basename(file.originalname || safeName).slice(0, 80), storageProvider: 'local' };
};

/**
 * Compute live 40% advance / remaining balance summary for a project based on obtained payments.
 */
const computeProjectBilling = (project, quotations, payments) => {
  const projQuotes = quotations.filter((q) => q.projectId === project.id);
  const acceptedQuote = projQuotes.find((q) => {
    const s = String(q.status || '').toLowerCase();
    return (s === 'accepted' || s === 'approved') && Number(q.quotedAmount || q.finalAmount || 0) > 0;
  });
  const latestQuoted = projQuotes.find((q) => Number(q.quotedAmount || 0) > 0);

  const projectTotal = Math.max(
    0,
    Math.round(
      Number(
        acceptedQuote?.quotedAmount ||
        acceptedQuote?.finalAmount ||
        latestQuoted?.quotedAmount ||
        project.expectedAmount ||
        project.budget ||
        0
      )
    )
  );

  const advanceTarget = Math.round(projectTotal * (ADVANCE_PERCENT / 100));
  const projPayments = payments.filter((p) => p.projectId === project.id && p.status !== 'refunded');
  const isPaid = (p) => p.status === 'success' || p.status === 'paid';

  const corePayments = projPayments.filter((p) => p.phase === 'advance' || p.phase === 'remaining' || !p.phase);
  const optionalPayments = projPayments.filter((p) => p.phase === 'per_change' || p.phase === 'maintenance');

  const advancePaid = corePayments.filter((p) => (p.phase === 'advance' || !p.phase) && isPaid(p)).reduce((s, p) => s + Number(p.amount || 0), 0);
  const remainingPaid = corePayments.filter((p) => p.phase === 'remaining' && isPaid(p)).reduce((s, p) => s + Number(p.amount || 0), 0);
  const corePaid = advancePaid + remainingPaid;

  const advanceInvoiced = corePayments.filter((p) => p.phase === 'advance' || !p.phase).reduce((s, p) => s + Number(p.amount || 0), 0);
  const advanceDue = Math.max(0, advanceTarget - advancePaid);
  const remainingDue = Math.max(0, projectTotal - corePaid);
  const suggestedRemaining = Math.max(0, projectTotal - Math.max(advancePaid, advanceInvoiced > 0 ? advanceInvoiced : advanceTarget));

  const optionalPaid = optionalPayments.filter(isPaid).reduce((s, p) => s + Number(p.amount || 0), 0);
  const optionalTotal = optionalPayments.reduce((s, p) => s + Number(p.amount || 0), 0);

  return {
    projectId: project.id,
    projectTotal,
    advancePercent: ADVANCE_PERCENT,
    advanceTarget,
    advancePaid,
    advanceDue,
    remainingPaid,
    corePaid,
    remainingDue,
    suggestedRemaining,
    optionalTotal,
    optionalPaid,
    totalObtained: corePaid + optionalPaid,
    grandTotalWithOptional: projectTotal + optionalTotal,
    grandRemainingWithOptional: Math.max(0, projectTotal + optionalTotal - (corePaid + optionalPaid))
  };
};

// GET payment account details (UPI, QR image, bank account) — authenticated clients & admins
router.get('/settings', authenticate, async (req, res) => {
  try {
    const settings = await dbHelper.paymentSettings.get();
    return res.json({ success: true, settings });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to load payment account details.' });
  }
});

// UPDATE payment account details (admin only)
router.put('/settings', authenticate, requireRole('admin'), csrfCheck, async (req, res) => {
  try {
    const b = req.body || {};
    const upiUrl = String(b.upiUrl || '').trim();
    if (upiUrl && !/^(upi:\/\/|https:\/\/|http:\/\/)/i.test(upiUrl)) {
      return res.status(400).json({ success: false, message: 'UPI URL must start with upi:// or https://.' });
    }
    const qrImageUrl = String(b.qrImageUrl || '').trim();
    if (qrImageUrl && !(qrImageUrl.startsWith('/uploads/') || isSafeHttpUrl(qrImageUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid QR image URL.' });
    }

    const updated = await dbHelper.paymentSettings.save({
      upiId: String(b.upiId || '').trim().slice(0, 120),
      upiUrl: upiUrl.slice(0, 500),
      accountHolder: String(b.accountHolder || 'Zentrio').trim().slice(0, 120),
      bankName: String(b.bankName || '').trim().slice(0, 120),
      accountNumber: String(b.accountNumber || '').trim().slice(0, 60),
      ifsc: String(b.ifsc || '').trim().toUpperCase().slice(0, 20),
      ...(qrImageUrl !== '' || b.clearQr ? { qrImageUrl: b.clearQr ? '' : qrImageUrl } : {}),
      notes: String(b.notes || '').trim().slice(0, 400)
    });
    return res.json({ success: true, settings: updated });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to save payment account details.' });
  }
});

// UPLOAD payment QR image (admin only -> Cloudinary)
router.post('/settings/qr', authenticate, requireRole('admin'), csrfCheck, (req, res, next) => {
  imageUpload.single('qr')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'QR image file is required.' });
    const stored = await storePaymentImage(req.file, 'zentrio/payment-qr', 'qr');
    const updated = await dbHelper.paymentSettings.save({ qrImageUrl: stored.url });
    return res.json({ success: true, settings: updated, storageProvider: stored.storageProvider });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
    return res.status(500).json({ success: false, message: 'Failed to upload QR image.' });
  }
});

// Get all payments + computed 40%/60% project billing summaries
router.get('/', authenticate, async (req, res) => {
  try {
    const [payments, projects, quotations, paymentSettings] = await Promise.all([
      dbHelper.payments.find(),
      dbHelper.projects.find(),
      dbHelper.quotations.find(),
      dbHelper.paymentSettings.get()
    ]);

    const confirmedProjects = projects.filter((p) =>
      CONFIRMED_PROJECT_STATUSES.has(String(p.status || '').toLowerCase())
    );
    const confirmedIds = new Set(confirmedProjects.map((p) => p.id));

    const billingSummaries = {};
    for (const proj of confirmedProjects) {
      billingSummaries[proj.id] = computeProjectBilling(proj, quotations, payments);
    }

    if (isAdminUser(req.user)) {
      return res.json({ success: true, payments, billingSummaries, paymentSettings });
    }

    const email = (req.user.email || '').toLowerCase();
    const userId = (req.user.id || '').toLowerCase();
    const scoped = payments.filter((p) => {
      const cid = String(p.clientId || '').toLowerCase();
      if (cid !== email && cid !== userId) return false;
      if (p.projectId && !confirmedIds.has(p.projectId)) return false;
      return true;
    });
    const scopedSummaries = {};
    for (const proj of confirmedProjects) {
      const cid = String(proj.clientId || '').toLowerCase();
      if (cid === email || cid === userId) {
        scopedSummaries[proj.id] = billingSummaries[proj.id];
      }
    }
    return res.json({ success: true, payments: scoped, billingSummaries: scopedSummaries, paymentSettings });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to load invoices and payments.' });
  }
});

// Create new invoice / payment entry with automatic 40% advance & remaining calculation (admin only)
router.post('/', authenticate, requireRole('admin'), csrfCheck, async (req, res) => {
  try {
    const body = req.body || {};
    const projectId = String(body.projectId || '').trim();
    const phase = String(body.phase || 'advance').trim().toLowerCase();

    if (!PAYMENT_PHASES.has(phase)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment phase. Must be advance, remaining, per_change, or maintenance.'
      });
    }

    let project = null;
    let computed = null;
    if (projectId) {
      const [foundProj, allQuotes, allPayments] = await Promise.all([
        dbHelper.projects.findOne('id', projectId),
        dbHelper.quotations.find(),
        dbHelper.payments.find()
      ]);
      project = foundProj;
      if (!project) {
        return res.status(404).json({ success: false, message: 'Project not found.' });
      }
      if (!CONFIRMED_PROJECT_STATUSES.has(String(project.status || '').toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: 'Invoices can only be issued after the project is confirmed by an administrator.'
        });
      }
      computed = computeProjectBilling(project, allQuotes, allPayments);
    }

    let amount = Number(body.amount);
    if (body.autoCalculate && computed) {
      if (phase === 'advance') amount = computed.advanceTarget;
      else if (phase === 'remaining') amount = computed.remainingDue;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'A valid positive amount is required.' });
    }

    const statusRaw = String(body.status || 'pending').toLowerCase();
    const normalizedStatus = (statusRaw === 'paid' || statusRaw === 'success') ? 'success' : 'pending';

    const payment = {
      id: `TXN-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      invoiceNumber: String(body.invoiceNumber || `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`),
      projectId: project ? project.id : projectId,
      projectTitle: project ? project.title : String(body.projectTitle || 'Custom Project'),
      clientId: project ? project.clientId : String(body.clientId || '').trim().toLowerCase(),
      clientName: project ? (project.clientName || project.clientId) : String(body.clientName || ''),
      phase,
      phaseLabel: PHASE_LABELS[phase],
      optional: phase === 'per_change' || phase === 'maintenance',
      projectTotalSnapshot: computed ? computed.projectTotal : Math.round(amount),
      advancePercent: ADVANCE_PERCENT,
      description: String(body.description || PHASE_LABELS[phase]).trim().slice(0, 300),
      amount: Math.round(amount),
      paymentMethod: String(body.paymentMethod || 'upi').trim(),
      status: normalizedStatus,
      dueDate: String(body.dueDate || '').trim(),
      date: new Date().toISOString()
    };

    await dbHelper.payments.save(payment.id, payment);

    if (payment.clientId) {
      notifyUserAndPush({
        userId: payment.clientId,
        targetRole: 'client',
        title: `New Invoice: ₹${payment.amount.toLocaleString('en-IN')}`,
        message: `${payment.phaseLabel} issued for ${payment.projectTitle} (${payment.invoiceNumber}).`,
        tag: `inv-${payment.id}`,
        url: '/admin/'
      }).catch(() => {});
    }

    return res.status(201).json({ success: true, payment, billing: computed });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to save payment record.' });
  }
});

// Client uploads payment screenshot + optional UTR reference to confirm payment
router.post('/:id/proof', authenticate, csrfCheck, (req, res, next) => {
  imageUpload.single('screenshot')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const payments = await dbHelper.payments.find();
    const existing = payments.find((p) => p.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }

    const email = String(req.user.email || '').toLowerCase();
    const uid = String(req.user.id || '').toLowerCase();
    const cid = String(existing.clientId || '').toLowerCase();
    if (!isAdminUser(req.user) && cid !== email && cid !== uid) {
      return res.status(403).json({ success: false, message: 'You can only upload payment proof for your own invoice.' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Payment screenshot image is required.' });
    }

    const stored = await storePaymentImage(req.file, 'zentrio/payment-proofs', `proof-${existing.id}`);
    const proof = {
      url: stored.url,
      fileName: stored.fileName,
      storageProvider: stored.storageProvider,
      utrReference: String(req.body?.utrReference || '').trim().slice(0, 80),
      note: String(req.body?.note || '').trim().slice(0, 300),
      uploadedBy: req.user.username || req.user.name || req.user.email,
      uploadedAt: new Date().toISOString()
    };

    const updated = {
      ...existing,
      status: existing.status === 'success' ? 'success' : 'pending_verification',
      proof,
      rejectionNote: '',
      updatedAt: new Date().toISOString()
    };
    await dbHelper.payments.save(existing.id, updated);

    notifyUserAndPush({
      userId: 'admin_team',
      targetRole: 'admin',
      title: `Payment Proof Uploaded`,
      message: `${existing.clientName || existing.clientId} uploaded proof for ${existing.invoiceNumber} (₹${Number(existing.amount).toLocaleString('en-IN')}).`,
      tag: `proof-${existing.id}`,
      url: '/admin/'
    }).catch(() => {});

    return res.json({ success: true, payment: updated });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ success: false, message: err.message });
    return res.status(500).json({ success: false, message: 'Failed to upload payment screenshot.' });
  }
});

// Update / confirm / reject invoice payment (admin only)
router.put('/:id', authenticate, requireRole('admin'), csrfCheck, async (req, res) => {
  try {
    const payments = await dbHelper.payments.find();
    const existing = payments.find((p) => p.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Invoice/payment record not found.' });
    }
    const body = req.body || {};
    let nextStatus = existing.status;
    if (body.status !== undefined) {
      const s = String(body.status).trim().toLowerCase();
      if (s === 'paid' || s === 'success') nextStatus = 'success';
      else if (s === 'pending' || s === 'rejected') nextStatus = 'pending';
      else if (s === 'pending_verification') nextStatus = 'pending_verification';
      else if (s === 'refunded') nextStatus = 'refunded';
    }
    const updated = {
      ...existing,
      status: nextStatus,
      ...(body.amount !== undefined && Number(body.amount) > 0 ? { amount: Math.round(Number(body.amount)) } : {}),
      ...(body.description !== undefined ? { description: String(body.description).trim().slice(0, 300) } : {}),
      ...(body.paymentMethod !== undefined ? { paymentMethod: String(body.paymentMethod).trim() } : {}),
      ...(body.dueDate !== undefined ? { dueDate: String(body.dueDate).trim() } : {}),
      ...(body.rejectionNote !== undefined ? { rejectionNote: String(body.rejectionNote).trim().slice(0, 300) } : {}),
      ...(nextStatus === 'success' ? { verifiedAt: new Date().toISOString(), rejectionNote: '' } : {}),
      updatedAt: new Date().toISOString()
    };
    await dbHelper.payments.save(existing.id, updated);

    if (existing.clientId && nextStatus !== existing.status) {
      const isConfirmed = nextStatus === 'success';
      notifyUserAndPush({
        userId: existing.clientId,
        targetRole: 'client',
        title: isConfirmed ? 'Payment Confirmed ✅' : 'Payment Proof Needs Update',
        message: isConfirmed
          ? `${existing.invoiceNumber} (₹${Number(updated.amount).toLocaleString('en-IN')}) has been verified and marked Paid.`
          : `Please re-upload proof for ${existing.invoiceNumber}. ${updated.rejectionNote || ''}`.trim(),
        tag: `inv-${existing.id}`,
        url: '/admin/'
      }).catch(() => {});
    }

    return res.json({ success: true, payment: updated });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to update payment record.' });
  }
});

module.exports = router;
