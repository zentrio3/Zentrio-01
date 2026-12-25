const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const {
  authenticate,
  csrfCheck,
  isAdminUser,
  writeAuditLog
} = require('../middleware/security');
const {
  getAssignmentWorkerIds,
  isWorkerAssignedToTask,
  recalculateProjectProgress,
  createNotification,
  notifyAssignmentWorkers
} = require('../services/workflowService');
const { createDeliveryForAssignment } = require('./deliveries');

const VALID_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const VALID_TASK_STATUSES = [
  'pending',
  'in_progress',
  'submitted',
  'under_review',
  'revision_required',
  'resubmitted',
  'completed',
  'rejected',
  'cancelled'
];

const resolveWorkersMetadata = async (workerIdsInput, primaryWorkerId) => {
  const allUsers = await dbHelper.users.find();
  const rawList = Array.isArray(workerIdsInput) && workerIdsInput.length > 0
    ? workerIdsInput
    : (primaryWorkerId ? [primaryWorkerId] : []);

  const uniqueIds = Array.from(new Set(rawList.map((id) => String(id).trim()).filter(Boolean)));
  const assignedWorkers = uniqueIds.map((wId) => {
    const found = allUsers.find(
      (u) =>
        (u.id && u.id.toLowerCase() === wId.toLowerCase()) ||
        (u.email && u.email.toLowerCase() === wId.toLowerCase())
    );
    return {
      id: found ? found.id : wId,
      name: found ? (found.username || found.name || wId) : (wId.toLowerCase().includes('zenora') ? 'Zenora AI' : wId),
      email: found ? (found.email || '') : ''
    };
  });

  return {
    workerId: assignedWorkers[0]?.id || '',
    workerIds: assignedWorkers.map((w) => w.id),
    assignedWorkers
  };
};

// Get assignments (Owner sees all; Worker sees only theirs; Client gets empty list)
router.get('/', authenticate, async (req, res) => {
  try {
    const tasks = await dbHelper.tasks.find();
    const role = String(req.user.role || 'client').toLowerCase();

    let scoped = [];
    if (isAdminUser(req.user)) {
      scoped = tasks;
    } else if (role === 'worker') {
      scoped = tasks.filter((t) => isWorkerAssignedToTask(t, req.user));
    } else {
      // Clients must never access internal worker assignments
      return res.json({ success: true, tasks: [], assignments: [] });
    }

    const { projectId, workerId, status, priority } = req.query;
    if (projectId) scoped = scoped.filter((t) => t.projectId === projectId);
    if (workerId) {
      const target = String(workerId).toLowerCase();
      scoped = scoped.filter((t) =>
        getAssignmentWorkerIds(t).some((id) => id.toLowerCase() === target)
      );
    }
    if (status) scoped = scoped.filter((t) => String(t.status || '').toLowerCase() === String(status).toLowerCase());
    if (priority) scoped = scoped.filter((t) => String(t.priority || '').toLowerCase() === String(priority).toLowerCase());

    return res.json({ success: true, tasks: scoped, assignments: scoped });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Get single assignment details (Owner or assigned Worker only)
router.get('/:id', authenticate, async (req, res) => {
  try {
    const task = await dbHelper.tasks.findOne('id', req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    if (!isAdminUser(req.user) && !isWorkerAssignedToTask(task, req.user)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.json({ success: true, task, assignment: task });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Create work assignment (Owner / Admin only)
router.post('/', authenticate, csrfCheck, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only administrators or owners can create work assignments.'
      });
    }

    const title = String(req.body.title || '').trim();
    const projectId = String(req.body.projectId || '').trim();
    const deadline = String(req.body.deadline || '').trim();

    if (!title) {
      return res.status(400).json({ success: false, message: 'Task title is required.' });
    }

    const resolvedWorkers = await resolveWorkersMetadata(req.body.workerIds, req.body.workerId);
    if (resolvedWorkers.workerIds.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one assigned worker is required.' });
    }

    const project = projectId ? await dbHelper.projects.findOne('id', projectId) : null;
    const priority = VALID_PRIORITIES.includes(String(req.body.priority || '').toLowerCase())
      ? String(req.body.priority).toLowerCase()
      : 'medium';

    const referenceFiles = Array.isArray(req.body.referenceFiles)
      ? req.body.referenceFiles.filter((f) => f && f.url)
      : [];

    const now = new Date().toISOString();
    const taskId = req.body.id || `ASN-${Math.floor(1000 + Math.random() * 9000)}`;

    const task = {
      ...req.body,
      id: taskId,
      projectId,
      projectTitle: req.body.projectTitle || (project ? project.title : 'General Project'),
      workerId: resolvedWorkers.workerId,
      workerIds: resolvedWorkers.workerIds,
      assignedWorkers: resolvedWorkers.assignedWorkers,
      title,
      description: String(req.body.description || '').trim(),
      instructions: String(req.body.instructions || '').trim(),
      expectedDeliverables: String(req.body.expectedDeliverables || '').trim(),
      referenceFiles,
      priority,
      deadline,
      status: VALID_TASK_STATUSES.includes(req.body.status) ? req.body.status : 'pending',
      progress: Number.isFinite(Number(req.body.progress)) ? Number(req.body.progress) : 0,
      deliveryCount: 0,
      assignedBy: req.user.id || req.user.email,
      assignedByName: req.user.username || req.user.name || 'Admin Owner',
      createdAt: req.body.createdAt || now,
      updatedAt: now
    };

    await dbHelper.tasks.save(task.id, task);
    const progressResult = await recalculateProjectProgress(projectId);

    await notifyAssignmentWorkers(task, {
      type: 'ASSIGNMENT_CREATED',
      title: 'New Work Assignment Received',
      message: `You were assigned "${task.title}" (${task.id}) for project "${task.projectTitle}"${deadline ? ` (Due: ${deadline})` : ''}.`
    });

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'ASSIGNMENT_CREATED',
      `Created assignment ${task.id} ("${task.title}") for workers [${resolvedWorkers.workerIds.join(', ')}]`,
      req
    );

    return res.json({
      success: true,
      task,
      assignment: task,
      project: progressResult ? progressResult.project : project
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Worker starts an assigned task
router.post('/:id/start', authenticate, csrfCheck, async (req, res) => {
  try {
    const existingTask = await dbHelper.tasks.findOne('id', req.params.id);
    if (!existingTask) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const adminUser = isAdminUser(req.user);
    const assignedWorker = isWorkerAssignedToTask(existingTask, req.user);
    if (!adminUser && !assignedWorker) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    if (existingTask.status === 'cancelled' || existingTask.status === 'completed') {
      return res.status(400).json({ success: false, message: `Cannot start a ${existingTask.status} assignment.` });
    }

    const now = new Date().toISOString();
    const updatedTask = {
      ...existingTask,
      status: 'in_progress',
      progress: Math.max(25, Number(existingTask.progress) || 0),
      startedAt: existingTask.startedAt || now,
      updatedAt: now
    };

    await dbHelper.tasks.save(existingTask.id, updatedTask);
    const progressResult = await recalculateProjectProgress(existingTask.projectId);

    const starterName = req.user.username || req.user.name || req.user.email;
    await createNotification({
      userId: 'admin_owner',
      targetRole: 'admin',
      type: 'ASSIGNMENT_STARTED',
      title: 'Worker Started Assignment',
      message: `${starterName} started working on "${existingTask.title}" (${existingTask.id}).`,
      projectId: existingTask.projectId || '',
      assignmentId: existingTask.id
    });

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'ASSIGNMENT_STARTED',
      `Assignment ${existingTask.id} started by ${starterName}`,
      req
    );

    return res.json({
      success: true,
      task: updatedTask,
      assignment: updatedTask,
      project: progressResult ? progressResult.project : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Update assignment (Owner edits/reassigns/cancels; Worker updates progress/in_progress)
router.put('/:id', authenticate, csrfCheck, async (req, res) => {
  try {
    const { id } = req.params;
    const existingTask = await dbHelper.tasks.findOne('id', id);

    if (!existingTask) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const adminUser = isAdminUser(req.user);
    const assignedWorker = isWorkerAssignedToTask(existingTask, req.user);

    if (!adminUser && !assignedWorker) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to update this assignment.'
      });
    }

    const now = new Date().toISOString();
    let updatedTask;

    if (adminUser) {
      const prevWorkerIds = getAssignmentWorkerIds(existingTask);
      const hasWorkerChange = req.body.workerIds !== undefined || req.body.workerId !== undefined;
      const resolvedWorkers = hasWorkerChange
        ? await resolveWorkersMetadata(req.body.workerIds, req.body.workerId)
        : {
            workerId: existingTask.workerId,
            workerIds: prevWorkerIds,
            assignedWorkers: existingTask.assignedWorkers || []
          };

      const nextStatus = VALID_TASK_STATUSES.includes(req.body.status)
        ? req.body.status
        : existingTask.status;

      const nextPriority = VALID_PRIORITIES.includes(String(req.body.priority || '').toLowerCase())
        ? String(req.body.priority).toLowerCase()
        : existingTask.priority;

      updatedTask = {
        ...existingTask,
        ...req.body,
        id,
        workerId: resolvedWorkers.workerId,
        workerIds: resolvedWorkers.workerIds,
        assignedWorkers: resolvedWorkers.assignedWorkers,
        priority: nextPriority,
        status: nextStatus,
        ...(nextStatus === 'cancelled' ? { cancelledAt: existingTask.cancelledAt || now } : (existingTask.cancelledAt ? { cancelledAt: existingTask.cancelledAt } : {})),
        ...(nextStatus === 'completed' ? { completedAt: existingTask.completedAt || now } : (existingTask.completedAt ? { completedAt: existingTask.completedAt } : {})),
        updatedAt: now
      };

      await dbHelper.tasks.save(id, updatedTask);

      // Notify on cancellation or reassignment
      if (nextStatus === 'cancelled' && existingTask.status !== 'cancelled') {
        await notifyAssignmentWorkers(updatedTask, {
          type: 'ASSIGNMENT_CANCELLED',
          title: 'Assignment Cancelled',
          message: `Assignment "${updatedTask.title}" (${updatedTask.id}) was cancelled by the Owner.`
        });
      } else if (hasWorkerChange) {
        const prevSet = new Set(prevWorkerIds.map((w) => w.toLowerCase()));
        const nextSet = new Set(resolvedWorkers.workerIds.map((w) => w.toLowerCase()));
        for (const wId of resolvedWorkers.workerIds) {
          if (!prevSet.has(wId.toLowerCase())) {
            await createNotification({
              userId: wId,
              targetRole: 'worker',
              type: 'ASSIGNMENT_REASSIGNED',
              title: 'New Assignment Assigned',
              message: `You were assigned to "${updatedTask.title}" (${updatedTask.id}).`,
              projectId: updatedTask.projectId || '',
              assignmentId: updatedTask.id
            });
          }
        }
        for (const oldId of prevWorkerIds) {
          if (!nextSet.has(oldId.toLowerCase())) {
            await createNotification({
              userId: oldId,
              targetRole: 'worker',
              type: 'ASSIGNMENT_REASSIGNED',
              title: 'Assignment Reassigned',
              message: `Assignment "${updatedTask.title}" (${updatedTask.id}) has been reassigned to another team member.`,
              projectId: updatedTask.projectId || '',
              assignmentId: updatedTask.id
            });
          }
        }
      }

      await writeAuditLog(
        req.user.id || req.user.email,
        req.user.email,
        'ASSIGNMENT_UPDATED',
        `Updated assignment ${updatedTask.id} (status: ${updatedTask.status})`,
        req
      );
    } else {
      // Workers cannot self-approve deliveries or reassign/cancel tasks
      const requestedStatus = req.body.status;
      if (requestedStatus === 'completed' || requestedStatus === 'cancelled') {
        return res.status(403).json({
          success: false,
          message: 'Workers cannot mark assignments completed or cancelled directly. Submit a delivery for Owner approval.'
        });
      }

      const allowedWorkerStatuses = ['pending', 'in_progress'];
      const nextStatus = allowedWorkerStatuses.includes(requestedStatus)
        ? requestedStatus
        : existingTask.status;

      const nextProgress = req.body.progress !== undefined
        ? Math.max(0, Math.min(95, Number(req.body.progress) || 0))
        : (nextStatus === 'in_progress' ? Math.max(25, Number(existingTask.progress) || 0) : existingTask.progress);

      updatedTask = {
        ...existingTask,
        status: nextStatus,
        progress: nextProgress,
        startedAt: nextStatus === 'in_progress' ? (existingTask.startedAt || now) : existingTask.startedAt,
        updatedAt: now
      };

      await dbHelper.tasks.save(id, updatedTask);

      if (nextStatus === 'in_progress' && existingTask.status === 'pending') {
        const starterName = req.user.username || req.user.name || req.user.email;
        await createNotification({
          userId: 'admin_owner',
          targetRole: 'admin',
          type: 'ASSIGNMENT_STARTED',
          title: 'Worker Started Assignment',
          message: `${starterName} started working on "${existingTask.title}" (${existingTask.id}).`,
          projectId: existingTask.projectId || '',
          assignmentId: existingTask.id
        });
      }
    }

    const progressResult = await recalculateProjectProgress(updatedTask.projectId);

    return res.json({
      success: true,
      task: updatedTask,
      assignment: updatedTask,
      project: progressResult ? progressResult.project : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Soft-cancel assignment (Owner / Admin only; preserves delivery history)
router.delete('/:id', authenticate, csrfCheck, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only administrators or owners can cancel assignments.'
      });
    }

    const existingTask = await dbHelper.tasks.findOne('id', req.params.id);
    if (!existingTask) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const now = new Date().toISOString();
    const cancelledTask = {
      ...existingTask,
      status: 'cancelled',
      cancelledAt: now,
      updatedAt: now
    };
    await dbHelper.tasks.save(existingTask.id, cancelledTask);
    const progressResult = await recalculateProjectProgress(existingTask.projectId);

    await notifyAssignmentWorkers(cancelledTask, {
      type: 'ASSIGNMENT_CANCELLED',
      title: 'Assignment Cancelled',
      message: `Assignment "${cancelledTask.title}" (${cancelledTask.id}) was cancelled by the Owner.`
    });

    await writeAuditLog(
      req.user.id || req.user.email,
      req.user.email,
      'ASSIGNMENT_CANCELLED',
      `Soft-cancelled assignment ${cancelledTask.id} (delivery history preserved)`,
      req
    );

    return res.json({
      success: true,
      task: cancelledTask,
      assignment: cancelledTask,
      project: progressResult ? progressResult.project : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Submit work for an assigned task (bridges cleanly to deliveries collection)
router.post('/:id/submit', authenticate, csrfCheck, async (req, res) => {
  try {
    const existingTask = await dbHelper.tasks.findOne('id', req.params.id);
    if (!existingTask) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const adminUser = isAdminUser(req.user);
    const assignedWorker = isWorkerAssignedToTask(existingTask, req.user);
    if (!adminUser && !assignedWorker) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not assigned to this task.'
      });
    }

    const project = existingTask.projectId
      ? await dbHelper.projects.findOne('id', existingTask.projectId)
      : null;

    const result = await createDeliveryForAssignment({
      assignment: existingTask,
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
      `Delivery ${result.delivery.id} (v${result.delivery.version}) submitted for assignment ${existingTask.id}`,
      req
    );

    return res.json({
      success: true,
      task: result.assignment,
      assignment: result.assignment,
      delivery: result.delivery,
      project: result.project,
      submission: {
        id: result.delivery.id,
        notes: result.delivery.completionNotes,
        url: result.delivery.liveUrl || result.delivery.githubUrl || '#',
        fileName: result.delivery.files?.[0]?.fileName || result.delivery.title,
        submittedBy: result.delivery.workerName,
        submittedAt: result.delivery.submittedAt
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
