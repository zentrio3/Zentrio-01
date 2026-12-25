const { dbHelper } = require('../database/db');
const { matchesWorkerIdentity } = require('../middleware/security');

const getAssignmentWorkerIds = (task) => {
  if (!task) return [];
  const ids = new Set();
  if (task.workerId) ids.add(String(task.workerId).trim());
  if (Array.isArray(task.workerIds)) {
    for (const id of task.workerIds) {
      if (id) ids.add(String(id).trim());
    }
  }
  return Array.from(ids);
};

const isWorkerAssignedToTask = (task, user) => {
  if (!task || !user) return false;
  if (matchesWorkerIdentity(task.workerId, user)) return true;
  if (Array.isArray(task.workerIds) && task.workerIds.some((id) => matchesWorkerIdentity(id, user))) {
    return true;
  }
  if (Array.isArray(task.assignedWorkers) && task.assignedWorkers.some((w) =>
    matchesWorkerIdentity(w?.id, user) ||
    matchesWorkerIdentity(w?.email, user) ||
    matchesWorkerIdentity(w?.name, user)
  )) {
    return true;
  }
  return false;
};

const isWorkerAssignedToProject = (project, user, tasks) => {
  if (!project || !user) return false;
  if (matchesWorkerIdentity(project.assignedWorkerId, user)) return true;
  if (matchesWorkerIdentity(project.assignedWorkerName, user)) return true;
  if (Array.isArray(tasks)) {
    return tasks.some(
      (t) => t.projectId === project.id && t.status !== 'cancelled' && isWorkerAssignedToTask(t, user)
    );
  }
  return false;
};

const isTaskOverdue = (task) => {
  if (!task || !task.deadline) return false;
  if (task.status === 'completed' || task.status === 'cancelled') return false;
  const todayStr = new Date().toISOString().split('T')[0];
  return String(task.deadline).slice(0, 10) < todayStr;
};

const isTaskDeadlineApproaching = (task) => {
  if (!task || !task.deadline) return false;
  if (task.status === 'completed' || task.status === 'cancelled') return false;
  const todayStr = new Date().toISOString().split('T')[0];
  const dueStr = String(task.deadline).slice(0, 10);
  if (dueStr < todayStr) return false;
  const dueMs = new Date(`${dueStr}T23:59:59Z`).getTime();
  const diffHours = (dueMs - Date.now()) / (1000 * 60 * 60);
  return diffHours >= 0 && diffHours <= 48;
};

const computeProjectStats = (projectId, tasks, deliveries) => {
  const projectTasks = (tasks || []).filter((t) => t.projectId === projectId);
  const activeTasks = projectTasks.filter((t) => t.status !== 'cancelled');
  const projectDeliveries = (deliveries || []).filter((d) => d.projectId === projectId);

  const workerIdSet = new Set();
  let pending = 0;
  let inProgress = 0;
  let submitted = 0;
  let underReview = 0;
  let revisionRequired = 0;
  let rejected = 0;
  let approved = 0;
  let overdue = 0;
  let weightSum = 0;

  for (const task of activeTasks) {
    for (const wId of getAssignmentWorkerIds(task)) {
      workerIdSet.add(wId);
    }

    if (isTaskOverdue(task)) overdue++;

    const status = String(task.status || 'pending').toLowerCase();
    if (status === 'completed') {
      approved++;
      weightSum += 100;
    } else if (status === 'under_review') {
      underReview++;
      weightSum += 85;
    } else if (status === 'submitted' || status === 'resubmitted') {
      submitted++;
      weightSum += 80;
    } else if (status === 'revision_required') {
      revisionRequired++;
      weightSum += 60;
    } else if (status === 'rejected') {
      rejected++;
      weightSum += 40;
    } else if (status === 'in_progress') {
      inProgress++;
      const pct = Number(task.progress);
      weightSum += Number.isFinite(pct) && pct > 0 ? Math.min(80, Math.max(20, pct)) : 40;
    } else {
      pending++;
      weightSum += 0;
    }
  }

  const deliveriesUnderReview = projectDeliveries.filter(
    (d) => d.status === 'Under Review' || d.status === 'Submitted' || d.status === 'Resubmitted'
  ).length;
  const approvedDeliveries = projectDeliveries.filter((d) => d.status === 'Approved').length;

  const progressPercent = activeTasks.length > 0
    ? Math.round(weightSum / activeTasks.length)
    : null;

  return {
    totalAssignments: activeTasks.length,
    cancelledAssignments: projectTasks.length - activeTasks.length,
    assignedWorkersCount: workerIdSet.size,
    assignedWorkerIds: Array.from(workerIdSet),
    pending,
    inProgress,
    submitted,
    underReview,
    revisionRequired,
    rejected,
    approved,
    overdue,
    deliveriesCount: projectDeliveries.length,
    deliveriesUnderReview,
    approvedDeliveries,
    progressPercent
  };
};

const recalculateProjectProgress = async (projectId) => {
  if (!projectId) return null;
  const project = await dbHelper.projects.findOne('id', projectId);
  if (!project) return null;

  const [tasks, deliveries] = await Promise.all([
    dbHelper.tasks.find(),
    dbHelper.deliveries.find()
  ]);

  const stats = computeProjectStats(projectId, tasks, deliveries);
  if (stats.progressPercent !== null) {
    const nextProject = {
      ...project,
      progress: stats.progressPercent
    };
    await dbHelper.projects.save(projectId, nextProject);
    return { project: nextProject, stats };
  }
  return { project, stats };
};

const createNotification = async ({
  userId = '',
  targetRole = 'worker',
  type = 'INFO',
  title = 'Workspace Update',
  message = '',
  projectId = '',
  assignmentId = '',
  deliveryId = ''
}) => {
  const notif = {
    id: `NTF-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
    userId: String(userId || ''),
    targetRole: String(targetRole || 'worker').toLowerCase(),
    type,
    title,
    message,
    projectId,
    assignmentId,
    deliveryId,
    read: false,
    createdAt: new Date().toISOString()
  };
  await dbHelper.notifications.save(notif.id, notif);
  return notif;
};

const notifyAssignmentWorkers = async (task, payload) => {
  const workerIds = getAssignmentWorkerIds(task);
  const created = [];
  for (const wId of workerIds) {
    created.push(
      await createNotification({
        userId: wId,
        targetRole: 'worker',
        projectId: task.projectId || '',
        assignmentId: task.id,
        ...payload
      })
    );
  }
  return created;
};

const scanDeadlineNotifications = async () => {
  const [tasks, existingNotifs] = await Promise.all([
    dbHelper.tasks.find(),
    dbHelper.notifications.find()
  ]);
  const todayStr = new Date().toISOString().split('T')[0];

  const hasTodayNotif = (type, assignmentId, userId) =>
    existingNotifs.some(
      (n) =>
        n.type === type &&
        n.assignmentId === assignmentId &&
        String(n.userId || '').toLowerCase() === String(userId || '').toLowerCase() &&
        String(n.createdAt || '').startsWith(todayStr)
    );

  for (const task of tasks) {
    if (!task || task.status === 'completed' || task.status === 'cancelled') continue;
    const workerIds = getAssignmentWorkerIds(task);

    if (isTaskOverdue(task)) {
      for (const wId of workerIds) {
        if (!hasTodayNotif('DEADLINE_OVERDUE', task.id, wId)) {
          await createNotification({
            userId: wId,
            targetRole: 'worker',
            type: 'DEADLINE_OVERDUE',
            title: 'Assignment Deadline Overdue',
            message: `Task "${task.title}" (${task.id}) was due on ${task.deadline}. Please update progress or submit delivery.`,
            projectId: task.projectId || '',
            assignmentId: task.id
          });
        }
      }
      if (!hasTodayNotif('DEADLINE_OVERDUE', task.id, 'admin_owner')) {
        await createNotification({
          userId: 'admin_owner',
          targetRole: 'admin',
          type: 'DEADLINE_OVERDUE',
          title: 'Assignment Overdue',
          message: `Assignment "${task.title}" (${task.id}) for project ${task.projectTitle || task.projectId} is overdue (Due: ${task.deadline}).`,
          projectId: task.projectId || '',
          assignmentId: task.id
        });
      }
    } else if (isTaskDeadlineApproaching(task)) {
      for (const wId of workerIds) {
        if (!hasTodayNotif('DEADLINE_APPROACHING', task.id, wId)) {
          await createNotification({
            userId: wId,
            targetRole: 'worker',
            type: 'DEADLINE_APPROACHING',
            title: 'Assignment Deadline Approaching',
            message: `Reminder: Task "${task.title}" (${task.id}) is due on ${task.deadline}.`,
            projectId: task.projectId || '',
            assignmentId: task.id
          });
        }
      }
    }
  }
};

module.exports = {
  getAssignmentWorkerIds,
  isWorkerAssignedToTask,
  isWorkerAssignedToProject,
  isTaskOverdue,
  isTaskDeadlineApproaching,
  computeProjectStats,
  recalculateProjectProgress,
  createNotification,
  notifyAssignmentWorkers,
  scanDeadlineNotifications
};
