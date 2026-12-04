import {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
} from '../modules/notifications/notification.model.js';
import { createAndDeliverNotification } from '../modules/notifications/notifications.service.js';
import { TASK_STATUSES, Task } from '../modules/tasks/task.model.js';

export const DEFAULT_SCHEDULER_INTERVAL_MS = 15 * 60 * 1000;
export const DEFAULT_STARTUP_DELAY_MS = 10 * 1000;
export const DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Formats the deterministic due-soon deduplication key for a task and due date.
 *
 * @param {string} taskId
 * @param {Date | string} dueDate
 * @returns {string}
 */
export function buildTaskDueSoonDeduplicationKey(taskId, dueDate) {
  const dueDateISO = dueDate instanceof Date ? dueDate.toISOString() : new Date(dueDate).toISOString();
  return `task_due_soon:${String(taskId)}:${dueDateISO}`;
}

/**
 * Executes a single due-soon check across active, non-completed tasks due within 24 hours.
 * Safe against concurrent/overlapping invocations and duplicate-key collisions (11000).
 *
 * @param {{ now?: Date, logger?: import('pino').Logger, deliverNotification?: typeof createAndDeliverNotification }} [options]
 * @returns {Promise<{ scanned: number, created: number, deduplicated: number, skippedOverlap?: boolean }>}
 */
export async function runTaskDueCheck({
  now = new Date(),
  logger = null,
  deliverNotification = createAndDeliverNotification,
} = {}) {
  const windowEnd = new Date(now.getTime() + DUE_SOON_WINDOW_MS);

  const dueSoonTasks = await Task.find({
    isArchived: { $ne: true },
    status: { $ne: TASK_STATUSES.COMPLETED },
    dueDate: { $gte: now, $lte: windowEnd },
  })
    .select('_id title assignedTo dueDate status')
    .lean();

  let created = 0;
  let deduplicated = 0;

  for (const task of dueSoonTasks) {
    const dueDateISO = new Date(task.dueDate).toISOString();
    const deduplicationKey = buildTaskDueSoonDeduplicationKey(task._id, dueDateISO);

    try {
      // eslint-disable-next-line no-await-in-loop
      const result = await deliverNotification({
        recipient: task.assignedTo,
        type: NOTIFICATION_TYPES.TASK_DUE_SOON,
        title: `Task due soon: ${task.title}`,
        message: `Task "${task.title}" is due at ${dueDateISO}.`,
        entityType: NOTIFICATION_ENTITY_TYPES.TASK,
        entityId: task._id,
        deduplicationKey,
      });

      if (result?.created) {
        created += 1;
      } else if (result?.deduplicated) {
        deduplicated += 1;
      }
    } catch (err) {
      logger?.warn(
        { err, taskId: String(task._id) },
        'Failed to process due-soon reminder for task'
      );
    }
  }

  return {
    scanned: dueSoonTasks.length,
    created,
    deduplicated,
  };
}

/**
 * Creates a controllable in-process due-soon scheduler instance with overlap protection
 * and clean start/stop lifecycle for server startup and graceful shutdown.
 *
 * MVP Single-Process Limitation:
 * Runs in-process inside a single Node.js API instance. If horizontally scaled across
 * multiple API instances, move to a single dedicated worker or acquire a MongoDB lease lock.
 *
 * @param {{
 *   logger?: import('pino').Logger,
 *   intervalMs?: number,
 *   startupDelayMs?: number,
 *   deliverNotification?: typeof createAndDeliverNotification
 * }} [options]
 */
export function createTaskDueScheduler({
  logger = null,
  intervalMs = DEFAULT_SCHEDULER_INTERVAL_MS,
  startupDelayMs = DEFAULT_STARTUP_DELAY_MS,
  deliverNotification = createAndDeliverNotification,
} = {}) {
  let startupTimer = null;
  let intervalTimer = null;
  let isRunning = false;
  let isStarted = false;

  async function executeCheck(now = new Date()) {
    if (isRunning) {
      return { scanned: 0, created: 0, deduplicated: 0, skippedOverlap: true };
    }
    isRunning = true;
    try {
      return await runTaskDueCheck({ now, logger, deliverNotification });
    } catch (err) {
      logger?.error({ err }, 'Task due-soon scheduler check failed');
      return { scanned: 0, created: 0, deduplicated: 0, error: true };
    } finally {
      isRunning = false;
    }
  }

  function start() {
    if (isStarted) {
      return;
    }
    isStarted = true;

    startupTimer = setTimeout(() => {
      startupTimer = null;
      executeCheck().catch(() => {});
    }, startupDelayMs);
    if (typeof startupTimer.unref === 'function') {
      startupTimer.unref();
    }

    intervalTimer = setInterval(() => {
      executeCheck().catch(() => {});
    }, intervalMs);
    if (typeof intervalTimer.unref === 'function') {
      intervalTimer.unref();
    }

    logger?.info(
      { intervalMs, startupDelayMs },
      'In-process task due-soon scheduler started'
    );
  }

  function stop() {
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
    if (intervalTimer) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
    isStarted = false;
    logger?.info('In-process task due-soon scheduler stopped');
  }

  return {
    start,
    stop,
    runNow: executeCheck,
    isRunning: () => isRunning,
    isStarted: () => isStarted,
  };
}
