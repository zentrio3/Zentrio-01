const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const {
  authenticate,
  csrfCheck,
  isAdminUser,
  validateEmail,
  validatePhone,
  writeAuditLog
} = require('../middleware/security');
const { createNotification } = require('../services/workflowService');

const QUOTATION_STATUSES = [
  'Draft',
  'Submitted',
  'Under Review',
  'Additional Information Required',
  'Requirements Clarification',
  'Quotation Prepared',
  'Quotation Generated',
  'Sent to Client',
  'Accepted',
  'Approved',
  'Rejected',
  'Cancelled',
  'Converted to Project'
];

const COMPLEXITIES = ['basic', 'intermediate', 'advanced'];

const normalizeSelection = (list, catalog) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const matched = [];
  for (const raw of list) {
    const key = String(typeof raw === 'object' && raw !== null ? (raw.id || raw.name || '') : raw || '')
      .trim()
      .toLowerCase();
    if (!key) continue;
    const found = (catalog || []).find(
      (item) =>
        item.active !== false &&
        (String(item.id || '').toLowerCase() === key || String(item.name || '').toLowerCase() === key)
    );
    if (found && !seen.has(found.id)) {
      seen.add(found.id);
      matched.push(found);
    }
  }
  return matched;
};

const calculateBudgetBreakdown = (config, input, allowAdminOverrides = false) => {
  const services = normalizeSelection(input.selectedServices, config.services);
  const features = normalizeSelection(input.selectedFeatures, config.features);
  const optionals = normalizeSelection(input.optionalServices, config.optionalServices);

  const baseDevelopmentCost = services.reduce((sum, s) => sum + Number(s.basePrice || 0), 0);
  const featuresSum = features.reduce((sum, f) => sum + Number(f.price || 0), 0);

  const moduleCount = Math.max(1, Math.min(200, Number(input.moduleCount) || 1));
  const includedBase = Number(config.includedBaseModules ?? 5);
  const perExtra = Number(config.perExtraModulePrice ?? 500);
  const extraModules = Math.max(0, moduleCount - includedBase);
  const moduleSurcharge = extraModules * perExtra;
  const additionalFeaturesCost = featuresSum + moduleSurcharge;

  const complexity = COMPLEXITIES.includes(String(input.complexity || '').toLowerCase())
    ? String(input.complexity).toLowerCase()
    : 'basic';
  const multipliers = config.complexityMultipliers || { basic: 0, intermediate: 0.2, advanced: 0.4 };
  const complexityRate = Number(multipliers[complexity] ?? 0);
  const complexityAdjustment = Math.round((baseDevelopmentCost + additionalFeaturesCost) * complexityRate);

  const optionalServicesCost = optionals.reduce((sum, o) => sum + Number(o.price || 0), 0);

  const subtotalBeforeDiscount =
    baseDevelopmentCost + additionalFeaturesCost + complexityAdjustment + optionalServicesCost;

  // Discounts: auto-apply eligible bundle discounts + matching promo code
  const appliedDiscounts = [];
  let discountAmount = 0;
  const codeInput = String(input.discountCode || '').trim().toUpperCase();

  for (const disc of config.discounts || []) {
    if (disc.active === false) continue;
    const minSvc = Number(disc.minServices || 1);
    const matchesCode = codeInput && String(disc.code || '').toUpperCase() === codeInput;
    const autoEligible = Boolean(disc.autoApply) && services.length >= minSvc;
    if ((matchesCode && services.length >= minSvc) || autoEligible) {
      const amt =
        disc.type === 'percent'
          ? Math.round((subtotalBeforeDiscount * Number(disc.value || 0)) / 100)
          : Number(disc.value || 0);
      if (amt > 0) {
        discountAmount += amt;
        appliedDiscounts.push({
          id: disc.id,
          code: disc.code,
          name: disc.name,
          amount: amt
        });
      }
    }
  }

  const adminPriceAdjustment = allowAdminOverrides ? Number(input.adminPriceAdjustment || 0) : 0;
  const customDiscountAmount = allowAdminOverrides ? Math.max(0, Number(input.customDiscountAmount || 0)) : 0;
  if (customDiscountAmount > 0) {
    discountAmount += customDiscountAmount;
    appliedDiscounts.push({
      id: 'disc_admin_custom',
      code: 'ADMIN_OFFER',
      name: 'Administrator Special Offer',
      amount: customDiscountAmount
    });
  }

  const finalEstimatedAmount = Math.max(
    0,
    Math.round(subtotalBeforeDiscount + adminPriceAdjustment - discountAmount)
  );

  return {
    selectedServices: services.map((s) => ({ id: s.id, name: s.name, basePrice: Number(s.basePrice) })),
    selectedFeatures: features.map((f) => ({ id: f.id, name: f.name, price: Number(f.price) })),
    optionalServices: optionals.map((o) => ({ id: o.id, name: o.name, price: Number(o.price) })),
    moduleCount,
    extraModules,
    moduleSurcharge,
    complexity,
    complexityRate,
    baseDevelopmentCost,
    additionalFeaturesCost,
    complexityAdjustment,
    optionalServicesCost,
    adminPriceAdjustment,
    discountAmount,
    appliedDiscounts,
    finalEstimatedAmount,
    currency: config.currency || 'INR',
    disclaimer:
      'This displayed amount is an initial estimate. Final quotation is subject to project requirement analysis and approval.'
  };
};

const buildMilestonesWithAmounts = (rawMilestones, totalAmount, fallbackMilestones) => {
  const source =
    Array.isArray(rawMilestones) && rawMilestones.length > 0
      ? rawMilestones
      : fallbackMilestones || [
          { label: 'Initial Advance', percentage: 40 },
          { label: 'Development Milestone', percentage: 30 },
          { label: 'Final Delivery', percentage: 30 }
        ];
  return source.map((m, idx) => {
    const pct = Number(m.percentage || 0);
    return {
      id: m.id || `ms_${idx + 1}`,
      label: String(m.label || `Milestone ${idx + 1}`).trim(),
      percentage: pct,
      amount: Math.round((totalAmount * pct) / 100)
    };
  });
};

const isQuotationOwner = (quotation, user) => {
  if (!quotation || !user) return false;
  const email = String(user.email || '').trim().toLowerCase();
  const userId = String(user.id || '').trim().toLowerCase();
  return (
    (quotation.userId && String(quotation.userId).trim().toLowerCase() === userId) ||
    (quotation.clientId && String(quotation.clientId).trim().toLowerCase() === email) ||
    (quotation.clientId && String(quotation.clientId).trim().toLowerCase() === userId) ||
    (quotation.email && String(quotation.email).trim().toLowerCase() === email)
  );
};

// Get pricing configuration (authenticated users)
router.get('/pricing-config', authenticate, async (req, res) => {
  try {
    const config = await dbHelper.pricingConfig.get();
    return res.json({ success: true, config });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Update pricing configuration (Admin only)
router.put('/pricing-config', authenticate, csrfCheck, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied: Owner / Admin only.' });
    }
    const current = await dbHelper.pricingConfig.get();
    const body = req.body || {};

    const nextConfig = {
      ...current,
      ...(Array.isArray(body.services) ? { services: body.services } : {}),
      ...(Array.isArray(body.features) ? { features: body.features } : {}),
      ...(Array.isArray(body.optionalServices) ? { optionalServices: body.optionalServices } : {}),
      ...(Array.isArray(body.discounts) ? { discounts: body.discounts } : {}),
      ...(body.complexityMultipliers ? { complexityMultipliers: body.complexityMultipliers } : {}),
      ...(body.perExtraModulePrice !== undefined
        ? { perExtraModulePrice: Math.max(0, Number(body.perExtraModulePrice) || 0) }
        : {}),
      ...(body.includedBaseModules !== undefined
        ? { includedBaseModules: Math.max(1, Number(body.includedBaseModules) || 1) }
        : {}),
      ...(Array.isArray(body.defaultPaymentMilestones)
        ? { defaultPaymentMilestones: body.defaultPaymentMilestones }
        : {})
    };

    const saved = await dbHelper.pricingConfig.save(nextConfig);
    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'PRICING_CONFIG_UPDATED',
      'Updated service base prices, features, or discount rules',
      req
    );

    return res.json({ success: true, config: saved });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Server-side dynamic budget estimation preview
router.post('/estimate', authenticate, csrfCheck, async (req, res) => {
  try {
    const config = await dbHelper.pricingConfig.get();
    const breakdown = calculateBudgetBreakdown(config, req.body || {}, false);
    const paymentMilestones = buildMilestonesWithAmounts(
      null,
      breakdown.finalEstimatedAmount,
      config.defaultPaymentMilestones
    );
    return res.json({ success: true, breakdown, paymentMilestones });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// List quotations (Admin sees all; Client sees own; Worker denied)
router.get('/', authenticate, async (req, res) => {
  try {
    const all = await dbHelper.quotations.find();
    const role = String(req.user.role || 'client').toLowerCase();

    let scoped = [];
    if (isAdminUser(req.user)) {
      scoped = all;
    } else if (role === 'client') {
      scoped = all.filter((q) => isQuotationOwner(q, req.user));
    } else {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const { status, search } = req.query;
    if (status && status !== 'all') {
      scoped = scoped.filter((q) => String(q.status || '').toLowerCase() === String(status).toLowerCase());
    }
    if (search) {
      const qStr = String(search).toLowerCase();
      scoped = scoped.filter(
        (q) =>
          String(q.id || '').toLowerCase().includes(qStr) ||
          String(q.projectTitle || '').toLowerCase().includes(qStr) ||
          String(q.clientName || '').toLowerCase().includes(qStr) ||
          String(q.email || '').toLowerCase().includes(qStr)
      );
    }

    const sorted = [...scoped].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    return res.json({ success: true, quotations: sorted });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Get single quotation
router.get('/:id', authenticate, async (req, res) => {
  try {
    const quotation = await dbHelper.quotations.findOne('id', req.params.id);
    if (!quotation) {
      return res.status(404).json({ success: false, message: 'Quotation not found.' });
    }
    if (!isAdminUser(req.user) && !isQuotationOwner(quotation, req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    return res.json({ success: true, quotation });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Save or update a quotation draft (Client or Admin)
const saveQuotationDraftHandler = async (req, res) => {
  try {
    const body = req.body || {};
    const draftId = req.params.id || body.id || body.draftId;
    let existing = null;

    if (draftId) {
      existing = await dbHelper.quotations.findOne('id', draftId);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Draft quotation not found.' });
      }
      if (!isQuotationOwner(existing, req.user) && !isAdminUser(req.user)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (existing.status !== 'Draft') {
        return res.status(400).json({ success: false, message: 'Only Draft quotations can be updated as a draft.' });
      }
    }

    const config = await dbHelper.pricingConfig.get();
    const breakdown = calculateBudgetBreakdown(config, body, false);
    const paymentMilestones = buildMilestonesWithAmounts(
      null,
      breakdown.finalEstimatedAmount,
      config.defaultPaymentMilestones
    );

    const now = new Date();
    const nowIso = now.toISOString();
    const id = existing ? existing.id : `QTN-DRF-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter((f) => f && f.url)
      : (existing?.attachments || []);

    const draft = {
      ...(existing || {}),
      id,
      version: existing?.version || 1,
      userId: req.user.id || req.user.email,
      clientId: req.user.email || req.user.id,
      clientName: String(body.clientName ?? existing?.clientName ?? req.user.name ?? req.user.username ?? '').trim(),
      email: String(body.email ?? existing?.email ?? req.user.email ?? '').trim().toLowerCase(),
      phone: String(body.phone ?? body.mobile ?? existing?.phone ?? req.user.mobile ?? '').trim(),
      company: String(body.company ?? body.companyName ?? body.organization ?? existing?.company ?? req.user.organization ?? req.user.companyName ?? '').trim(),
      projectCategory: String(body.projectCategory ?? existing?.projectCategory ?? '').trim(),
      projectTitle: String(body.projectTitle ?? body.projectName ?? existing?.projectTitle ?? '').trim(),
      description: String(body.description ?? existing?.description ?? '').trim(),
      businessObjectives: String(body.businessObjectives ?? existing?.businessObjectives ?? '').trim(),
      technicalRequirements: String(body.technicalRequirements ?? existing?.technicalRequirements ?? '').trim(),
      selectedServices: breakdown.selectedServices,
      selectedFeatures: breakdown.selectedFeatures,
      optionalServices: breakdown.optionalServices,
      moduleCount: breakdown.moduleCount,
      preferredTech: String(body.preferredTech ?? existing?.preferredTech ?? '').trim(),
      budgetRange: String(body.budgetRange ?? existing?.budgetRange ?? '').trim(),
      complexity: breakdown.complexity,
      expectedDeliveryDate: String(body.expectedDeliveryDate ?? body.projectDeadline ?? existing?.expectedDeliveryDate ?? '').trim(),
      additionalRequirements: String(body.additionalRequirements ?? existing?.additionalRequirements ?? '').trim(),
      attachments,
      discountCode: String(body.discountCode ?? existing?.discountCode ?? '').trim().toUpperCase(),
      currentStep: Math.max(1, Math.min(5, Number(body.currentStep ?? existing?.currentStep ?? 1))),
      breakdown,
      paymentMilestones,
      status: 'Draft',
      isDraft: true,
      history: existing?.history || [
        {
          id: `QH-${Date.now().toString(36).toUpperCase()}`,
          version: 1,
          status: 'Draft',
          amount: breakdown.finalEstimatedAmount,
          actor: req.user.name || req.user.username || req.user.email,
          note: 'Quotation draft saved.',
          createdAt: nowIso
        }
      ],
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(draft.id, draft);
    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'QUOTATION_DRAFT_SAVED',
      `Saved quotation draft ${draft.id}`,
      req
    );

    return res.status(existing ? 200 : 201).json({ success: true, quotation: draft });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

router.post('/draft', authenticate, csrfCheck, saveQuotationDraftHandler);
router.put('/:id/draft', authenticate, csrfCheck, saveQuotationDraftHandler);

// Delete a user's own Draft quotation
router.delete('/:id/draft', authenticate, csrfCheck, async (req, res) => {
  try {
    const existing = await dbHelper.quotations.findOne('id', req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Draft quotation not found.' });
    }
    if (!isQuotationOwner(existing, req.user) && !isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (existing.status !== 'Draft') {
      return res.status(400).json({ success: false, message: 'Only Draft quotations can be deleted.' });
    }
    if (typeof dbHelper.quotations.delete === 'function') {
      await dbHelper.quotations.delete(existing.id);
    } else {
      await dbHelper.quotations.save(existing.id, { ...existing, status: 'Cancelled', isDraft: false, updatedAt: new Date().toISOString() });
    }
    return res.json({ success: true, message: 'Draft deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Request quotation for an ALREADY-REQUESTED project (no fixed price; custom quoted by Admin)
router.post('/from-project', authenticate, csrfCheck, async (req, res) => {
  try {
    const projectId = String(req.body?.projectId || '').trim();
    const notes = String(req.body?.notes || '').trim();
    if (!projectId) {
      return res.status(400).json({ success: false, message: 'Please select a requested project.' });
    }
    const project = await dbHelper.projects.findOne('id', projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }
    const callerEmail = String(req.user.email || '').toLowerCase();
    const callerId = String(req.user.id || '').toLowerCase();
    const ownsProject =
      String(project.clientId || '').toLowerCase() === callerEmail ||
      String(project.clientId || '').toLowerCase() === callerId;
    if (!isAdminUser(req.user) && !ownsProject) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expectedAmount = Number(project.expectedAmount ?? project.budget ?? 0);
    const id = `QTN-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const validUntil = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const quotation = {
      id,
      version: 1,
      projectId: project.id,
      userId: req.user.id || req.user.email,
      clientId: project.clientId,
      clientName: project.clientName || req.user.username || req.user.name || req.user.email,
      email: project.clientId,
      company: project.clientCompany || '',
      projectCategory: project.category || 'Custom Software',
      projectTitle: project.title,
      description: project.description || '',
      criticality: project.criticality || 'standard',
      expectedAmount,
      quotedAmount: 0,
      additionalRequirements: notes,
      breakdown: {
        finalEstimatedAmount: expectedAmount,
        currency: 'INR',
        customQuote: true
      },
      paymentPhases: [
        { phase: 'advance', label: 'Advance', optional: false, amount: 0 },
        { phase: 'remaining', label: 'Remaining', optional: false, amount: 0 },
        { phase: 'per_change', label: 'Per Change', optional: true, amount: 0 },
        { phase: 'maintenance', label: 'Maintenance', optional: true, amount: 0 }
      ],
      status: 'Submitted',
      isDraft: false,
      validityDays: 15,
      validUntil,
      history: [
        {
          id: `QH-${Date.now().toString(36).toUpperCase()}`,
          version: 1,
          status: 'Submitted',
          amount: expectedAmount,
          actor: req.user.name || req.user.username || req.user.email,
          note: notes || 'Quotation requested for existing submitted project.',
          createdAt: nowIso
        }
      ],
      createdAt: nowIso,
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(id, quotation);
    await createNotification({
      userId: 'admin_owner',
      targetRole: 'admin',
      type: 'QUOTATION_SUBMITTED',
      title: 'Project Quotation Requested',
      message: `${quotation.clientName} requested a custom quotation for "${project.title}" (${project.id}).`,
      projectId: project.id
    });
    return res.status(201).json({ success: true, quotation });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to request quotation.' });
  }
});

// Submit new quotation request (Client or Admin) - also supports finalizing a Draft via draftId
router.post('/', authenticate, csrfCheck, async (req, res) => {
  try {
    const body = req.body || {};
    const draftId = body.draftId ? String(body.draftId).trim() : '';
    let existingDraft = null;
    if (draftId) {
      existingDraft = await dbHelper.quotations.findOne('id', draftId);
      if (!existingDraft) {
        return res.status(404).json({ success: false, message: 'Draft quotation not found.' });
      }
      if (!isQuotationOwner(existingDraft, req.user) && !isAdminUser(req.user)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (existingDraft.status !== 'Draft') {
        return res.status(400).json({ success: false, message: 'This quotation has already been submitted.' });
      }
    }

    const clientName = String(body.clientName || req.user.username || req.user.name || '').trim();
    const email = String(body.email || req.user.email || '').trim().toLowerCase();
    const phone = String(body.phone || body.mobile || req.user.mobile || '').trim();
    const company = String(body.company || body.companyName || body.organization || req.user.organization || req.user.companyName || '').trim();
    const projectCategory = String(body.projectCategory || '').trim();
    const projectTitle = String(body.projectTitle || body.projectName || '').trim();
    const description = String(body.description || '').trim();
    const businessObjectives = String(body.businessObjectives || '').trim();
    const technicalRequirements = String(body.technicalRequirements || '').trim();
    const budgetRange = String(body.budgetRange || '').trim();
    const complexity = String(body.complexity || 'basic').trim().toLowerCase();
    const expectedDeliveryDate = String(body.expectedDeliveryDate || body.projectDeadline || '').trim();
    const preferredTech = String(body.preferredTech || '').trim();
    const additionalRequirements = String(body.additionalRequirements || '').trim();
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter((f) => f && f.url)
      : [];

    if (!clientName || clientName.length < 2) {
      return res.status(400).json({ success: false, field: 'clientName', message: 'Client name is required.' });
    }
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ success: false, field: 'email', message: 'Valid email address is required.' });
    }
    if (!phone || !validatePhone(phone)) {
      return res.status(400).json({ success: false, field: 'phone', message: 'Valid phone number (7–15 digits) is required.' });
    }
    if (String(req.user.accountType || '').toLowerCase() === 'organization' && (!company || company.length < 2)) {
      return res.status(400).json({ success: false, field: 'company', message: 'Organization name is required for organization accounts before submitting a quotation.' });
    }
    if (!projectTitle || projectTitle.length < 3) {
      return res.status(400).json({ success: false, field: 'projectTitle', message: 'Project title is required.' });
    }
    if (!description || description.length < 10) {
      return res.status(400).json({ success: false, field: 'description', message: 'Project description (min 10 characters) is required.' });
    }
    if (!COMPLEXITIES.includes(complexity)) {
      return res.status(400).json({ success: false, field: 'complexity', message: 'Complexity must be Basic, Intermediate, or Advanced.' });
    }
    if (!expectedDeliveryDate) {
      return res.status(400).json({ success: false, field: 'expectedDeliveryDate', message: 'Expected delivery date is required.' });
    }

    const config = await dbHelper.pricingConfig.get();
    const breakdown = calculateBudgetBreakdown(config, body, false);
    if (breakdown.selectedServices.length === 0) {
      return res.status(400).json({ success: false, field: 'selectedServices', message: 'Select at least one service category.' });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const validUntil = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const quotationId = existingDraft ? existingDraft.id : `QTN-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const paymentMilestones = buildMilestonesWithAmounts(
      null,
      breakdown.finalEstimatedAmount,
      config.defaultPaymentMilestones
    );

    const quotation = {
      id: quotationId,
      version: existingDraft?.version || 1,
      userId: req.user.id || req.user.email,
      clientId: req.user.email || req.user.id,
      clientName,
      email,
      phone,
      company,
      projectCategory: projectCategory || breakdown.selectedServices.map((s) => s.name).join(', '),
      projectTitle,
      description,
      businessObjectives,
      technicalRequirements,
      budgetRange,
      scopeOfWork:
        `Delivery of ${breakdown.selectedServices.map((s) => s.name).join(', ')} (${breakdown.complexity.toUpperCase()} complexity, ~${breakdown.moduleCount} modules/pages).`,
      selectedServices: breakdown.selectedServices,
      selectedFeatures: breakdown.selectedFeatures,
      optionalServices: breakdown.optionalServices,
      moduleCount: breakdown.moduleCount,
      preferredTech,
      complexity,
      expectedDeliveryDate,
      additionalRequirements,
      attachments,
      discountCode: String(body.discountCode || '').trim().toUpperCase(),
      breakdown,
      paymentMilestones,
      supportTerms: 'Includes 30 days post-delivery bug-fix warranty and deployment assistance.',
      validityDays: 15,
      validUntil,
      status: 'Submitted',
      isDraft: false,
      history: [
        {
          id: `QH-${Date.now().toString(36).toUpperCase()}`,
          version: existingDraft?.version || 1,
          status: 'Submitted',
          amount: breakdown.finalEstimatedAmount,
          actor: clientName,
          note: existingDraft ? 'Draft quotation finalized and submitted by client.' : 'Initial project requirement & quotation request submitted by client.',
          createdAt: nowIso
        },
        ...(Array.isArray(existingDraft?.history) ? existingDraft.history : [])
      ],
      createdAt: existingDraft?.createdAt || nowIso,
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(quotation.id, quotation);

    await createNotification({
      userId: 'admin_owner',
      targetRole: 'admin',
      type: 'QUOTATION_SUBMITTED',
      title: 'New Quotation Request',
      message: `${clientName} submitted quotation ${quotation.id} for "${projectTitle}" (Est. ₹${breakdown.finalEstimatedAmount.toLocaleString('en-IN')}).`
    });

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'QUOTATION_SUBMITTED',
      `Created quotation ${quotation.id} for "${projectTitle}" (₹${breakdown.finalEstimatedAmount})`,
      req
    );

    return res.status(201).json({ success: true, quotation });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Admin updates quotation (prices, features, milestones, status, send revised quotation)
router.put('/:id', authenticate, csrfCheck, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied: Owner / Admin only.' });
    }
    const existing = await dbHelper.quotations.findOne('id', req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Quotation not found.' });
    }

    const body = req.body || {};
    const config = await dbHelper.pricingConfig.get();

    // Custom project-linked quotation flow (no fixed catalog price required)
    if (existing.projectId && body.quotedAmount !== undefined) {
      const quotedAmount = Math.max(0, Math.round(Number(body.quotedAmount) || 0));
      const advanceAmount = Math.max(0, Math.round(Number(body.advanceAmount ?? quotedAmount * 0.4) || 0));
      const remainingAmount = Math.max(0, quotedAmount - advanceAmount);
      const nextStatus =
        body.status && QUOTATION_STATUSES.includes(body.status)
          ? body.status
          : (body.sendToClient ? 'Sent to Client' : existing.status);
      const nextVersion = body.sendToClient || nextStatus === 'Sent to Client' ? (existing.version || 1) + 1 : (existing.version || 1);
      const nowIso = new Date().toISOString();
      const actorName = req.user.username || req.user.name || 'Admin Owner';
      const updated = {
        ...existing,
        version: nextVersion,
        quotedAmount,
        adminNotes: body.adminNotes !== undefined ? String(body.adminNotes) : existing.adminNotes,
        breakdown: {
          ...(existing.breakdown || {}),
          finalEstimatedAmount: quotedAmount,
          currency: 'INR',
          customQuote: true
        },
        paymentPhases: [
          { phase: 'advance', label: 'Advance', optional: false, amount: advanceAmount },
          { phase: 'remaining', label: 'Remaining', optional: false, amount: remainingAmount },
          { phase: 'per_change', label: 'Per Change', optional: true, amount: Math.max(0, Math.round(Number(body.perChangeAmount) || 0)) },
          { phase: 'maintenance', label: 'Maintenance', optional: true, amount: Math.max(0, Math.round(Number(body.maintenanceAmount) || 0)) }
        ],
        status: nextStatus,
        history: [
          {
            id: `QH-${Date.now().toString(36).toUpperCase()}`,
            version: nextVersion,
            status: nextStatus,
            amount: quotedAmount,
            actor: actorName,
            note: String(body.adminNotes || `Custom quotation sent: ₹${quotedAmount.toLocaleString('en-IN')}`).trim(),
            createdAt: nowIso
          },
          ...(Array.isArray(existing.history) ? existing.history : [])
        ],
        updatedAt: nowIso
      };
      await dbHelper.quotations.save(existing.id, updated);
      if (updated.clientId) {
        await createNotification({
          userId: updated.clientId,
          targetRole: 'client',
          type: 'QUOTATION_UPDATED',
          title: `Quotation ${updated.id} Updated`,
          message: `Quotation for "${updated.projectTitle}" is now "${nextStatus}" (₹${quotedAmount.toLocaleString('en-IN')}).`,
          projectId: updated.projectId
        });
      }
      return res.json({ success: true, quotation: updated });
    }

    const calcInput = {
      selectedServices: body.selectedServices !== undefined ? body.selectedServices : existing.selectedServices,
      selectedFeatures: body.selectedFeatures !== undefined ? body.selectedFeatures : existing.selectedFeatures,
      optionalServices: body.optionalServices !== undefined ? body.optionalServices : existing.optionalServices,
      moduleCount: body.moduleCount !== undefined ? body.moduleCount : existing.moduleCount,
      complexity: body.complexity !== undefined ? body.complexity : existing.complexity,
      discountCode: body.discountCode !== undefined ? body.discountCode : existing.discountCode,
      adminPriceAdjustment:
        body.adminPriceAdjustment !== undefined
          ? body.adminPriceAdjustment
          : (existing.breakdown?.adminPriceAdjustment || 0),
      customDiscountAmount:
        body.customDiscountAmount !== undefined
          ? body.customDiscountAmount
          : (existing.customDiscountAmount || 0)
    };

    const breakdown = calculateBudgetBreakdown(config, calcInput, true);
    if (breakdown.selectedServices.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one service must remain selected.' });
    }

    let rawMilestones = existing.paymentMilestones;
    if (Array.isArray(body.paymentMilestones) && body.paymentMilestones.length > 0) {
      const totalPct = body.paymentMilestones.reduce((sum, m) => sum + Number(m.percentage || 0), 0);
      if (Math.round(totalPct) !== 100) {
        return res.status(400).json({
          success: false,
          message: `Payment milestone percentages must total 100% (currently ${totalPct}%).`
        });
      }
      rawMilestones = body.paymentMilestones;
    }

    const paymentMilestones = buildMilestonesWithAmounts(
      rawMilestones,
      breakdown.finalEstimatedAmount,
      config.defaultPaymentMilestones
    );

    const nextStatus =
      body.status && QUOTATION_STATUSES.includes(body.status)
        ? body.status
        : existing.status;

    const isRevisionSent = Boolean(body.sendToClient) || nextStatus === 'Sent to Client';
    const nextVersion = isRevisionSent ? (existing.version || 1) + 1 : (existing.version || 1);
    const nowIso = new Date().toISOString();
    const actorName = req.user.username || req.user.name || 'Admin Owner';

    const historyEntry = {
      id: `QH-${Date.now().toString(36).toUpperCase()}`,
      version: nextVersion,
      status: nextStatus,
      amount: breakdown.finalEstimatedAmount,
      actor: actorName,
      note: String(body.adminNotes || `Quotation updated to ${nextStatus}`).trim(),
      createdAt: nowIso
    };

    const updated = {
      ...existing,
      version: nextVersion,
      selectedServices: breakdown.selectedServices,
      selectedFeatures: breakdown.selectedFeatures,
      optionalServices: breakdown.optionalServices,
      moduleCount: breakdown.moduleCount,
      complexity: breakdown.complexity,
      discountCode: calcInput.discountCode,
      customDiscountAmount: Number(calcInput.customDiscountAmount || 0),
      expectedDeliveryDate: body.expectedDeliveryDate || existing.expectedDeliveryDate,
      scopeOfWork: body.scopeOfWork !== undefined ? String(body.scopeOfWork) : existing.scopeOfWork,
      supportTerms: body.supportTerms !== undefined ? String(body.supportTerms) : existing.supportTerms,
      adminNotes: body.adminNotes !== undefined ? String(body.adminNotes) : existing.adminNotes,
      breakdown,
      paymentMilestones,
      status: nextStatus,
      history: [historyEntry, ...(Array.isArray(existing.history) ? existing.history : [])],
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(existing.id, updated);

    if (updated.clientId) {
      await createNotification({
        userId: updated.clientId,
        targetRole: 'client',
        type: 'QUOTATION_UPDATED',
        title: `Quotation ${updated.id} Updated`,
        message: `Your quotation for "${updated.projectTitle}" is now "${nextStatus}" (v${nextVersion}, Est. ₹${breakdown.finalEstimatedAmount.toLocaleString('en-IN')}).`
      });
    }

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'QUOTATION_UPDATED',
      `Updated quotation ${updated.id} -> ${nextStatus} (₹${breakdown.finalEstimatedAmount})`,
      req
    );

    return res.json({ success: true, quotation: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Client accepts, rejects, or requests revision on a quotation
router.post('/:id/client-action', authenticate, csrfCheck, async (req, res) => {
  try {
    const existing = await dbHelper.quotations.findOne('id', req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Quotation not found.' });
    }
    if (!isQuotationOwner(existing, req.user) && !isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (existing.status === 'Converted to Project') {
      return res.status(400).json({ success: false, message: 'This quotation has already been converted to a project.' });
    }

    const action = String(req.body?.action || '').trim().toLowerCase();
    const note = String(req.body?.note || '').trim();
    const statusMap = {
      accept: 'Accepted',
      reject: 'Rejected',
      cancel: 'Cancelled',
      request_revision: 'Additional Information Required'
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) {
      return res.status(400).json({ success: false, message: 'Invalid action. Must be accept, reject, or request_revision.' });
    }
    if ((action === 'reject' || action === 'request_revision') && !note) {
      return res.status(400).json({ success: false, message: 'Please provide a reason or revision notes.' });
    }

    const nowIso = new Date().toISOString();
    const actorName = req.user.username || req.user.name || req.user.email;
    const updated = {
      ...existing,
      status: nextStatus,
      clientFeedback: note || existing.clientFeedback || '',
      history: [
        {
          id: `QH-${Date.now().toString(36).toUpperCase()}`,
          version: existing.version || 1,
          status: nextStatus,
          amount: existing.breakdown?.finalEstimatedAmount || 0,
          actor: actorName,
          note: note || `Client ${action}ed the quotation.`,
          createdAt: nowIso
        },
        ...(Array.isArray(existing.history) ? existing.history : [])
      ],
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(existing.id, updated);

    await createNotification({
      userId: 'admin_owner',
      targetRole: 'admin',
      type: `QUOTATION_CLIENT_${action.toUpperCase()}`,
      title: `Client ${nextStatus} Quotation ${existing.id}`,
      message: `${actorName} marked quotation ${existing.id} ("${existing.projectTitle}") as ${nextStatus}.${note ? ` Note: ${note}` : ''}`
    });

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      `QUOTATION_CLIENT_${action.toUpperCase()}`,
      `Client marked quotation ${existing.id} as ${nextStatus}`,
      req
    );

    return res.json({ success: true, quotation: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Convert an approved quotation into an active Project (Admin only)
router.post('/:id/convert', authenticate, csrfCheck, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied: Owner / Admin only.' });
    }
    const existing = await dbHelper.quotations.findOne('id', req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Quotation not found.' });
    }
    if (existing.status === 'Converted to Project' && existing.convertedProjectId) {
      return res.status(409).json({
        success: false,
        message: `Quotation is already converted to project ${existing.convertedProjectId}.`
      });
    }

    const nowIso = new Date().toISOString();
    const projectId = `PRJ-${Math.floor(1000 + Math.random() * 9000)}`;
    const techList = existing.preferredTech
      ? existing.preferredTech.split(',').map((t) => t.trim()).filter(Boolean)
      : existing.selectedServices.map((s) => s.name);

    const project = {
      id: projectId,
      quotationId: existing.id,
      title: existing.projectTitle,
      category: existing.selectedServices?.[0]?.name || 'Custom Software',
      description: existing.description,
      techRequired: techList,
      budget: existing.breakdown?.finalEstimatedAmount || 0,
      currency: existing.breakdown?.currency || 'INR',
      deadline: existing.expectedDeliveryDate,
      estimatedTimeline: `Target: ${existing.expectedDeliveryDate}`,
      clientId: existing.clientId || existing.email,
      clientName: existing.clientName,
      clientCompany: existing.company || 'Private client',
      status: 'approved',
      progress: 0,
      clientProgressEnabled: true,
      clientDeliveryEnabled: true,
      paymentMilestones: existing.paymentMilestones || [],
      milestones: [
        { id: 'm_init', title: 'Initial Advance & Kickoff', status: 'pending' },
        { id: 'm_dev', title: 'Core Development Milestone', status: 'pending' },
        { id: 'm_final', title: 'Final QA & Delivery', status: 'pending' }
      ],
      deliverables: (existing.attachments || []).map((att, idx) => ({
        id: att.id || `ref-${idx}`,
        name: att.fileName || att.originalName || 'Reference File',
        url: att.url,
        uploadedAt: nowIso.split('T')[0],
        uploadedBy: existing.clientName
      })),
      referenceFiles: existing.attachments || [],
      additionalNotes: existing.additionalRequirements || '',
      createdAt: nowIso
    };

    await dbHelper.projects.save(project.id, project);

    const updatedQuotation = {
      ...existing,
      status: 'Converted to Project',
      convertedProjectId: project.id,
      history: [
        {
          id: `QH-${Date.now().toString(36).toUpperCase()}`,
          version: existing.version || 1,
          status: 'Converted to Project',
          amount: existing.breakdown?.finalEstimatedAmount || 0,
          actor: req.user.username || req.user.name || 'Admin Owner',
          note: `Converted to active project ${project.id}.`,
          createdAt: nowIso
        },
        ...(Array.isArray(existing.history) ? existing.history : [])
      ],
      updatedAt: nowIso
    };

    await dbHelper.quotations.save(existing.id, updatedQuotation);

    if (existing.clientId) {
      await createNotification({
        userId: existing.clientId,
        targetRole: 'client',
        type: 'QUOTATION_CONVERTED',
        title: 'Quotation Converted to Project',
        message: `Your approved quotation ${existing.id} has been converted into active project ${project.id} ("${project.title}").`,
        projectId: project.id
      });
    }

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'QUOTATION_CONVERTED',
      `Converted quotation ${existing.id} into project ${project.id}`,
      req
    );

    return res.json({ success: true, quotation: updatedQuotation, project });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
