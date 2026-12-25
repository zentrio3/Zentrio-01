const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const { authenticate, csrfCheck, isAdminUser } = require('../middleware/security');
const {
  isWorkerAssignedToProject,
  computeProjectStats
} = require('../services/workflowService');

// Internal minimum valuation model (strictly server-side; never returned or disclosed to clients)
const CATEGORY_BASE_FLOOR = {
  'invitation design': 1000,
  'project report': 1500,
  'branding & logo': 2000,
  'ui/ux design': 6000,
  'web application': 8000,
  'data analytics': 10000,
  'mobile application': 12000,
  'ai chatbot / rag': 15000,
  'machine learning': 16000
};

const CRITICALITY_MULTIPLIER = {
  low: 1.0,
  standard: 1.0,
  medium: 1.25,
  high: 1.6,
  critical: 2.0
};

const normalizeCriticality = (val) => {
  const c = String(val || 'standard').trim().toLowerCase();
  if (c === 'low' || c === 'standard' || c === 'basic') return 'standard';
  if (c === 'medium' || c === 'intermediate') return 'medium';
  if (c === 'high' || c === 'advanced') return 'high';
  if (c === 'critical' || c === 'mission_critical' || c === 'urgent') return 'critical';
  return 'standard';
};

const computeInternalMinimum = (category, criticality) => {
  const catKey = String(category || '').trim().toLowerCase();
  let base = CATEGORY_BASE_FLOOR[catKey];
  if (!base) {
    if (/mobile|flutter|android|ios/.test(catKey)) base = 12000;
    else if (/ai|rag|llm|chatbot/.test(catKey)) base = 15000;
    else if (/machine|ml|vision|yolo/.test(catKey)) base = 16000;
    else if (/analytic|data|bi/.test(catKey)) base = 10000;
    else if (/ui|ux|design/.test(catKey)) base = 6000;
    else if (/brand|logo/.test(catKey)) base = 2000;
    else if (/report|doc/.test(catKey)) base = 1500;
    else if (/invit/.test(catKey)) base = 1000;
    else base = 5000;
  }
  const mult = CRITICALITY_MULTIPLIER[normalizeCriticality(criticality)] || 1.0;
  return Math.round(base * mult);
};

// Get all projects scoped to the logged-in user's role and identity
router.get('/', authenticate, async (req, res) => {
  try {
    const [projects, tasks, deliveries] = await Promise.all([
      dbHelper.projects.find(),
      dbHelper.tasks.find(),
      dbHelper.deliveries.find()
    ]);

    let scopedProjects = [];
    const role = (req.user.role || 'client').toLowerCase();
    const email = (req.user.email || '').toLowerCase();
    const userId = (req.user.id || '').toLowerCase();

    if (isAdminUser(req.user)) {
      scopedProjects = projects.map((p) => {
        const stats = computeProjectStats(p.id, tasks, deliveries);
        return {
          ...p,
          progress: stats.progressPercent !== null ? stats.progressPercent : (p.progress || 0),
          assignmentStats: stats
        };
      });
    } else if (role === 'worker') {
      scopedProjects = projects
        .filter((p) => isWorkerAssignedToProject(p, req.user, tasks))
        .map((p) => ({
          ...p,
          // Never expose internal financial/admin stats to workers unnecessarily
          assignmentStats: undefined
        }));
    } else {
      scopedProjects = projects
        .filter(
          (p) =>
            (p.clientId && p.clientId.toLowerCase() === email) ||
            (p.clientId && p.clientId.toLowerCase() === userId)
        )
        .map((p) => {
          const stats = computeProjectStats(p.id, tasks, deliveries);
          const approvedDeliveries = deliveries
            .filter((d) => d.projectId === p.id && d.status === 'Approved')
            .map((d) => ({
              id: d.id,
              title: d.title,
              description: d.description,
              version: d.version,
              liveUrl: d.liveUrl,
              files: d.files || [],
              approvedAt: d.approvedAt || d.reviewedAt || d.submittedAt
            }));

          return {
            ...p,
            progress: p.clientProgressEnabled === false
              ? (p.progress || 0)
              : (stats.progressPercent !== null ? stats.progressPercent : (p.progress || 0)),
            deliverables: (p.deliverables || []).filter((del) => !del.deliveryId || del.approved !== false),
            approvedDeliveries: p.clientDeliveryEnabled === false ? [] : approvedDeliveries
          };
        });
    }

    return res.json({ success: true, projects: scopedProjects });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Project assignment & delivery progress breakdown (Owner / Admin only)
router.get('/:id/progress', authenticate, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    const project = await dbHelper.projects.findOne('id', req.params.id);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }
    const [tasks, deliveries] = await Promise.all([
      dbHelper.tasks.find(),
      dbHelper.deliveries.find()
    ]);
    const stats = computeProjectStats(project.id, tasks, deliveries);
    return res.json({ success: true, projectId: project.id, stats });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Create new project for the authenticated client (explicit field allowlist)
router.post('/', authenticate, csrfCheck, async (req, res) => {
  try {
    const body = req.body || {};
    const safeDeliverables = Array.isArray(body.deliverables)
      ? body.deliverables.filter((f) => f && typeof f === 'object' && f.url)
      : [];
    const safeReferenceFiles = Array.isArray(body.referenceFiles)
      ? body.referenceFiles.filter((f) => f && typeof f === 'object' && f.url)
      : safeDeliverables;

    const rawExpected = Number(body.expectedAmount ?? body.budget);
    const criticality = normalizeCriticality(body.criticality);
    const category = String(body.category || '').trim();
    const title = String(body.title || '').trim();

    if (!title) {
      return res.status(400).json({ success: false, message: 'Project title is required.' });
    }
    if (!Number.isFinite(rawExpected) || rawExpected <= 0) {
      return res.status(400).json({ success: false, message: 'Please enter a valid expected budget amount.' });
    }
    // Enforce server-side minimum without ever disclosing the threshold value
    const minRequired = computeInternalMinimum(category, criticality);
    if (rawExpected < minRequired) {
      return res.status(400).json({
        success: false,
        code: 'BUDGET_BELOW_THRESHOLD',
        message: 'The entered expected amount is too low for the selected project scope and criticality. Please provide a realistic budget estimate and resubmit.'
      });
    }

    const project = {
      id: `PRJ-${Math.floor(1000 + Math.random() * 9000)}`,
      title,
      category,
      criticality,
      description: String(body.description || '').trim(),
      techRequired: Array.isArray(body.techRequired) ? body.techRequired.map((t) => String(t).trim()).filter(Boolean) : [],
      expectedAmount: Math.round(rawExpected),
      budget: Math.round(rawExpected),
      deadline: String(body.deadline || '').trim(),
      additionalNotes: String(body.additionalNotes || '').trim(),
      clientId: req.user.email,
      clientName: req.user.username || req.user.name || req.user.email,
      clientCompany: req.user.companyName || 'Private client',
      status: 'pending',
      progress: 0,
      clientProgressEnabled: true,
      clientDeliveryEnabled: true,
      milestones: [
        { id: 'm_init', title: 'Requirement Analysis & Quotation', status: 'pending' },
        { id: 'm_adv', title: 'Admin Confirmation & Advance', status: 'pending' },
        { id: 'm_dev', title: 'Development & Review', status: 'pending' },
        { id: 'm_final', title: 'Final Delivery & Remaining Settlement', status: 'pending' }
      ],
      deliverables: safeDeliverables,
      referenceFiles: safeReferenceFiles,
      createdAt: new Date().toISOString()
    };

    await dbHelper.projects.save(project.id, project);
    return res.json({ success: true, project });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Update project (save deliverables, milestones, worker assignments, status, etc.)
router.put('/:id', authenticate, csrfCheck, async (req, res) => {
  try {
    const { id } = req.params;
    const project = await dbHelper.projects.findOne('id', id);

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const role = (req.user.role || 'client').toLowerCase();
    const email = (req.user.email || '').toLowerCase();
    const userId = (req.user.id || '').toLowerCase();

    if (!isAdminUser(req.user)) {
      const isClientOwner =
        project.clientId &&
        (project.clientId.toLowerCase() === email || project.clientId.toLowerCase() === userId);
      let isAssignedWorker = false;
      if (role === 'worker') {
        const tasks = await dbHelper.tasks.find();
        isAssignedWorker = isWorkerAssignedToProject(project, req.user, tasks);
      }

      if (!isClientOwner && !isAssignedWorker) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You are not authorized to update this project.'
        });
      }
    }

    const body = req.body || {};
    let updatedProject;
    if (isAdminUser(req.user)) {
      updatedProject = {
        ...project,
        ...body,
        id,
        updatedAt: new Date().toISOString()
      };
    } else if (role === 'worker') {
      // Workers cannot alter client/billing/status/approval flags or publish approved deliverables directly
      updatedProject = {
        ...project,
        additionalNotes: body.additionalNotes !== undefined ? String(body.additionalNotes).trim() : project.additionalNotes,
        updatedAt: new Date().toISOString()
      };
    } else {
      // Clients can only update descriptive fields on their own project
      const allowedStatus = ['pending', 'cancelled'].includes(String(body.status || '').toLowerCase())
        ? String(body.status).toLowerCase()
        : project.status;
      updatedProject = {
        ...project,
        title: body.title !== undefined ? String(body.title).trim() : project.title,
        category: body.category !== undefined ? String(body.category).trim() : project.category,
        description: body.description !== undefined ? String(body.description).trim() : project.description,
        deadline: body.deadline !== undefined ? String(body.deadline).trim() : project.deadline,
        additionalNotes: body.additionalNotes !== undefined ? String(body.additionalNotes).trim() : project.additionalNotes,
        referenceFiles: Array.isArray(body.referenceFiles)
          ? body.referenceFiles.filter((f) => f && typeof f === 'object' && f.url)
          : (project.referenceFiles || []),
        status: allowedStatus,
        updatedAt: new Date().toISOString()
      };
    }
    await dbHelper.projects.save(id, updatedProject);
    return res.json({ success: true, project: updatedProject });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
