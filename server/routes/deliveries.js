const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const {
  authenticate,
  csrfCheck,
  isAdminUser,
  matchesWorkerIdentity,
  writeAuditLog
} = require('../middleware/security');
const {
  isWorkerAssignedToTask,
  recalculateProjectProgress,
  createNotification
} = require('../services/workflowService');

const DELIVERY_STATUSES = [
  'Submitted',
  'Under Review',
  'Revision Required',
  'Resubmitted',
  'Approved',
  'Rejected'
];

const canClientViewDelivery = (delivery, project, user) => {
  if (!delivery || !project || !user) return false;
  if (delivery.status !== 'Approved') return false;
  if (project.clientDeliveryEnabled === false) return false;
  const email = (user.email || '').toLowerCase();
  const userId = (user.id || '').toLowerCase();
  return (
    (project.clientId && project.clientId.toLowerCase() === email) ||
    (project.clientId && project.clientId.toLowerCase() === userId)
  );
};

// Shared helper to create a new delivery version for an assignment
const createDeliveryForAssignment = async ({ assignment, project, user, body }) => {
  const existingDeliveries = (await dbHelper.deliveries.find()).filter(
    (d) => d.assignmentId === assignment.id
  );
  const sortedPrev = [...existingDeliveries].sort((a, b) => (b.version || 1) - (a.version || 1));
  const latestPrev = sortedPrev[0];

  if (assignment.status === 'cancelled') {
    return { errorStatus: 400, errorMessage: 'Cannot submit delivery for a cancelled assignment.' };
  }
  if (latestPrev && latestPrev.status === 'Approved') {
    return { errorStatus: 400, errorMessage: 'This assignment delivery is already approved.' };
  }
  if (
    latestPrev &&
    (latestPrev.status === 'Submitted' || latestPrev.status === 'Under Review' || latestPrev.status === 'Resubmitted')
  ) {
    return {
      errorStatus: 409,
      errorMessage: 'A delivery is already awaiting owner review for this assignment.'
    };
  }

  const title = String(body.title || assignment.title || 'Work Delivery').trim();
  const description = String(body.description || '').trim();
  const completionNotes = String(body.completionNotes ?? body.submissionNotes ?? body.notes ?? '').trim();
  const githubUrl = String(body.githubUrl || '').trim();
  const liveUrl = String(body.liveUrl ?? body.submissionUrl ?? body.url ?? '').trim();
  const rawFiles = Array.isArray(body.files) ? body.files : [];

  const normalizedFiles = rawFiles
    .filter((f) => f && (f.url || f.fileName || f.originalName || f.name))
    .map((f) => ({
      id: f.id || `FIL-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      fileName: String(f.originalName || f.fileName || f.name || 'attachment'),
      url: String(f.url || '#'),
      size: Number(f.size || 0),
      mimeType: String(f.mimeType || 'application/octet-stream'),
      uploadedAt: f.uploadedAt || new Date().toISOString()
    }));

  if (normalizedFiles.length === 0 && body.submissionFileName && liveUrl) {
    normalizedFiles.push({
      id: `FIL-${Date.now().toString(36).toUpperCase()}`,
      fileName: String(body.submissionFileName),
      url: liveUrl,
      size: 0,
      mimeType: 'application/octet-stream',
      uploadedAt: new Date().toISOString()
    });
  }

  if (normalizedFiles.length === 0 && !githubUrl && !liveUrl && !completionNotes && !description) {
    return {
      errorStatus: 400,
      errorMessage: 'Please attach at least one file, repository/live URL, or completion notes.'
    };
  }

  const isResubmission = Boolean(
    latestPrev && (latestPrev.status === 'Revision Required' || latestPrev.status === 'Rejected')
  );
  const version = latestPrev ? (latestPrev.version || 1) + 1 : 1;
  const deliveryStatus = isResubmission ? 'Resubmitted' : 'Submitted';
  const submittedAt = new Date().toISOString();
  const workerName = user.username || user.name || user.email || user.id;
  const workerId = user.id || user.email;

  const deliveryId = `DELV-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  const delivery = {
    id: deliveryId,
    projectId: assignment.projectId || (project && project.id) || '',
    projectName: (project && project.title) || assignment.projectTitle || 'Client Project',
    assignmentId: assignment.id,
    assignmentTitle: assignment.title,
    workerId,
    workerName,
    version,
    title,
    description,
    completionNotes,
    githubUrl,
    liveUrl,
    files: normalizedFiles,
    status: deliveryStatus,
    feedback: [],
    submittedAt,
    updatedAt: submittedAt,
    isFinalApproved: false
  };

  await dbHelper.deliveries.save(delivery.id, delivery);

  const primaryUrl = liveUrl || githubUrl || (normalizedFiles[0] && normalizedFiles[0].url) || '#';
  const primaryFileName = (normalizedFiles[0] && normalizedFiles[0].fileName) || (githubUrl ? 'GitHub Repository' : title);

  const prevSubmissions = Array.isArray(assignment.submissions) ? assignment.submissions : [];
  const legacySub = {
    id: delivery.id,
    notes: completionNotes || description,
    url: primaryUrl,
    fileName: primaryFileName,
    submittedBy: workerName,
    submittedById: workerId,
    submittedAt
  };

  const updatedAssignment = {
    ...assignment,
    status: isResubmission ? 'resubmitted' : 'submitted',
    progress: 90,
    latestDeliveryId: delivery.id,
    latestDeliveryStatus: deliveryStatus,
    deliveryCount: existingDeliveries.length + 1,
    submissionNotes: completionNotes || description,
    submissionUrl: primaryUrl,
    submissionFileName: primaryFileName,
    submittedBy: workerName,
    submittedAt,
    updatedAt: submittedAt,
    submissions: [legacySub, ...prevSubmissions]
  };

  await dbHelper.tasks.save(assignment.id, updatedAssignment);
  const progressResult = await recalculateProjectProgress(assignment.projectId);

  await createNotification({
    userId: 'admin_owner',
    targetRole: 'admin',
    type: 'DELIVERY_SUBMITTED',
    title: isResubmission ? 'Delivery Resubmitted' : 'New Delivery Submitted',
    message: `${workerName} submitted "${title}" (v${version}) for assignment "${assignment.title}" (${assignment.id}).`,
    projectId: assignment.projectId || '',
    assignmentId: assignment.id,
    deliveryId: delivery.id
  });

  return {
    delivery,
    assignment: updatedAssignment,
    project: progressResult ? progressResult.project : project
  };
};

// Get deliveries scoped by role
router.get('/', authenticate, async (req, res) => {
  try {
    const [deliveries, projects] = await Promise.all([
      dbHelper.deliveries.find(),
      dbHelper.projects.find()
    ]);

    const role = String(req.user.role || 'client').toLowerCase();
    let scoped = [];

    if (isAdminUser(req.user)) {
      scoped = deliveries;
    } else if (role === 'worker') {
      scoped = deliveries.filter((d) => matchesWorkerIdentity(d.workerId, req.user));
    } else {
      const projectMap = new Map(projects.map((p) => [p.id, p]));
      scoped = deliveries.filter((d) => canClientViewDelivery(d, projectMap.get(d.projectId), req.user));
    }

    // Optional query filters
    const { projectId, workerId, assignmentId, status, search } = req.query;
    if (projectId) scoped = scoped.filter((d) => d.projectId === projectId);
    if (workerId) scoped = scoped.filter((d) => String(d.workerId || '').toLowerCase() === String(workerId).toLowerCase());
    if (assignmentId) scoped = scoped.filter((d) => d.assignmentId === assignmentId);
    if (status) scoped = scoped.filter((d) => String(d.status || '').toLowerCase() === String(status).toLowerCase());
    if (search) {
      const q = String(search).toLowerCase();
      scoped = scoped.filter((d) =>
        String(d.title || '').toLowerCase().includes(q) ||
        String(d.id || '').toLowerCase().includes(q) ||
        String(d.assignmentTitle || '').toLowerCase().includes(q) ||
        String(d.projectName || '').toLowerCase().includes(q) ||
        String(d.workerName || '').toLowerCase().includes(q)
      );
    }

    const sorted = [...scoped].sort(
      (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
    );
    return res.json({ success: true, deliveries: sorted });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Get single delivery
router.get('/:id', authenticate, async (req, res) => {
  try {
    const delivery = await dbHelper.deliveries.findOne('id', req.params.id);
    if (!delivery) {
      return res.status(404).json({ success: false, message: 'Delivery not found.' });
    }

    const role = String(req.user.role || 'client').toLowerCase();
    if (isAdminUser(req.user)) {
      return res.json({ success: true, delivery });
    }
    if (role === 'worker' && matchesWorkerIdentity(delivery.workerId, req.user)) {
      return res.json({ success: true, delivery });
    }
    if (role === 'client') {
      const project = await dbHelper.projects.findOne('id', delivery.projectId);
      if (canClientViewDelivery(delivery, project, req.user)) {
        return res.json({ success: true, delivery });
      }
    }

    return res.status(403).json({ success: false, message: 'Access denied.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Submit delivery for an assignment (Worker or Admin)
router.post('/', authenticate, csrfCheck, async (req, res) => {
  try {
    const assignmentId = req.body.assignmentId || req.body.taskId;
    if (!assignmentId) {
      return res.status(400).json({ success: false, message: 'assignmentId is required.' });
    }

    const assignment = await dbHelper.tasks.findOne('id', assignmentId);
    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const adminUser = isAdminUser(req.user);
    const assignedWorker = isWorkerAssignedToTask(assignment, req.user);

    if (!adminUser && !assignedWorker) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not assigned to this task.'
      });
    }

    const project = assignment.projectId
      ? await dbHelper.projects.findOne('id', assignment.projectId)
      : null;

    const result = await createDeliveryForAssignment({
      assignment,
      project,
      user: req.user,
      body: req.body
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ success: false, message: result.errorMessage });
    }

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'DELIVERY_SUBMITTED',
      `Delivery ${result.delivery.id} (v${result.delivery.version}) submitted for assignment ${assignment.id}`,
      req
    );

    return res.json({
      success: true,
      delivery: result.delivery,
      assignment: result.assignment,
      task: result.assignment,
      project: result.project
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Owner Review Action (Under Review, Approve, Request Revision, Reject)
const handleReview = async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only Owner / Admin can review, approve, reject, or request revisions on deliveries.'
      });
    }

    const delivery = await dbHelper.deliveries.findOne('id', req.params.id);
    if (!delivery) {
      return res.status(404).json({ success: false, message: 'Delivery not found.' });
    }

    const action = String(req.body.action || '').trim().toLowerCase();
    const feedbackText = String(req.body.feedback || req.body.reason || '').trim();

    const actionMap = {
      under_review: 'Under Review',
      approve: 'Approved',
      request_revision: 'Revision Required',
      reject: 'Rejected'
    };

    const nextDeliveryStatus = actionMap[action];
    if (!nextDeliveryStatus || !DELIVERY_STATUSES.includes(nextDeliveryStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid review action. Must be one of: under_review, approve, request_revision, reject.'
      });
    }

    if ((action === 'request_revision' || action === 'reject') && !feedbackText) {
      return res.status(400).json({
        success: false,
        message: action === 'reject'
          ? 'Please provide a rejection reason.'
          : 'Please provide detailed revision feedback.'
      });
    }

    const now = new Date().toISOString();
    const reviewerName = req.user.username || req.user.name || 'Admin Owner';
    const reviewerId = req.user.id || req.user.email;

    const feedbackEntry = {
      id: `FDB-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      action: nextDeliveryStatus,
      message: feedbackText || `Marked as ${nextDeliveryStatus}`,
      byUserId: reviewerId,
      byUserName: reviewerName,
      createdAt: now
    };

    const updatedDelivery = {
      ...delivery,
      status: nextDeliveryStatus,
      reviewedAt: now,
      reviewedBy: reviewerName,
      updatedAt: now,
      ...(action === 'approve' ? { approvedAt: now } : (delivery.approvedAt ? { approvedAt: delivery.approvedAt } : {})),
      ...(action === 'reject' ? { rejectedReason: feedbackText } : (delivery.rejectedReason ? { rejectedReason: delivery.rejectedReason } : {})),
      isFinalApproved: action === 'approve',
      feedback: [feedbackEntry, ...(Array.isArray(delivery.feedback) ? delivery.feedback : [])]
    };

    await dbHelper.deliveries.save(delivery.id, updatedDelivery);

    // Update linked assignment status
    let updatedAssignment = null;
    const assignment = await dbHelper.tasks.findOne('id', delivery.assignmentId);
    if (assignment) {
      const assignmentStatusMap = {
        under_review: 'under_review',
        approve: 'completed',
        request_revision: 'revision_required',
        reject: 'rejected'
      };
      updatedAssignment = {
        ...assignment,
        status: assignmentStatusMap[action],
        progress: action === 'approve' ? 100 : (action === 'under_review' ? 92 : 65),
        latestDeliveryId: delivery.id,
        latestDeliveryStatus: nextDeliveryStatus,
        ...(feedbackText ? { reviewFeedback: feedbackText } : (assignment.reviewFeedback ? { reviewFeedback: assignment.reviewFeedback } : {})),
        ...(action === 'approve' ? { completedAt: now } : (assignment.completedAt ? { completedAt: assignment.completedAt } : {})),
        updatedAt: now
      };
      await dbHelper.tasks.save(assignment.id, updatedAssignment);
    }

    // If approved, publish approved files/links to parent project deliverables for Client access
    let updatedProject = null;
    if (delivery.projectId) {
      const project = await dbHelper.projects.findOne('id', delivery.projectId);
      if (project && action === 'approve') {
        const existingDeliverables = Array.isArray(project.deliverables) ? project.deliverables : [];
        const newDeliverables = [];

        if (Array.isArray(delivery.files) && delivery.files.length > 0) {
          for (const f of delivery.files) {
            const alreadyLinked = existingDeliverables.some(
              (d) => d.deliveryId === delivery.id && d.url === f.url
            );
            if (!alreadyLinked) {
              newDeliverables.push({
                id: `DEL-${Math.floor(1000 + Math.random() * 9000)}`,
                name: `[Approved] ${delivery.title} - ${f.fileName}`,
                url: f.url,
                uploadedAt: now.split('T')[0],
                uploadedBy: delivery.workerName,
                taskId: delivery.assignmentId,
                deliveryId: delivery.id,
                approved: true
              });
            }
          }
        } else if (delivery.liveUrl || delivery.githubUrl) {
          const url = delivery.liveUrl || delivery.githubUrl;
          const alreadyLinked = existingDeliverables.some((d) => d.deliveryId === delivery.id);
          if (!alreadyLinked) {
            newDeliverables.push({
              id: `DEL-${Math.floor(1000 + Math.random() * 9000)}`,
              name: `[Approved] ${delivery.title}`,
              url,
              uploadedAt: now.split('T')[0],
              uploadedBy: delivery.workerName,
              taskId: delivery.assignmentId,
              deliveryId: delivery.id,
              approved: true
            });
          }
        }

        if (newDeliverables.length > 0) {
          await dbHelper.projects.save(project.id, {
            ...project,
            deliverables: [...existingDeliverables, ...newDeliverables]
          });
        }
      }
      const prog = await recalculateProjectProgress(delivery.projectId);
      updatedProject = prog ? prog.project : project;

      // Notify Client when final delivery is approved
      if (action === 'approve' && project && project.clientId && project.clientDeliveryEnabled !== false) {
        await createNotification({
          userId: project.clientId,
          targetRole: 'client',
          type: 'DELIVERY_APPROVED',
          title: 'Final Deliverable Approved',
          message: `A new approved deliverable "${delivery.title}" is now available for your project "${project.title}".`,
          projectId: project.id,
          assignmentId: delivery.assignmentId,
          deliveryId: delivery.id
        });
      }
    }

    // Notify worker of review decision
    const notifTypeMap = {
      under_review: 'DELIVERY_UNDER_REVIEW',
      approve: 'DELIVERY_APPROVED',
      request_revision: 'REVISION_REQUESTED',
      reject: 'DELIVERY_REJECTED'
    };
    const notifTitleMap = {
      under_review: 'Delivery Under Review',
      approve: 'Delivery Approved',
      request_revision: 'Revision Requested',
      reject: 'Delivery Rejected'
    };
    await createNotification({
      userId: delivery.workerId,
      targetRole: 'worker',
      type: notifTypeMap[action],
      title: notifTitleMap[action],
      message: feedbackText
        ? `Your delivery "${delivery.title}" (${delivery.id}) is ${nextDeliveryStatus}: ${feedbackText}`
        : `Your delivery "${delivery.title}" (${delivery.id}) is now ${nextDeliveryStatus}.`,
      projectId: delivery.projectId || '',
      assignmentId: delivery.assignmentId,
      deliveryId: delivery.id
    });

    await writeAuditLog(
      reviewerId,
      req.user.email,
      `DELIVERY_${action.toUpperCase()}`,
      `Delivery ${delivery.id} marked ${nextDeliveryStatus} by ${reviewerName}`,
      req
    );

    return res.json({
      success: true,
      delivery: updatedDelivery,
      assignment: updatedAssignment,
      task: updatedAssignment,
      project: updatedProject
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

router.put('/:id/review', authenticate, csrfCheck, handleReview);
router.post('/:id/review', authenticate, csrfCheck, handleReview);

module.exports = router;
module.exports.createDeliveryForAssignment = createDeliveryForAssignment;
