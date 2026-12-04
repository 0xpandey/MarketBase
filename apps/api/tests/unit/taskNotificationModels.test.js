import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { buildTaskDueSoonDeduplicationKey } from '../../src/jobs/taskDueScheduler.js';
import {
  NOTIFICATION_TYPES,
  Notification,
} from '../../src/modules/notifications/notification.model.js';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  Task,
} from '../../src/modules/tasks/task.model.js';
import { computeTaskTimingFlags } from '../../src/modules/tasks/tasks.service.js';

describe('Task & Notification models and timing helpers (unit)', () => {
  const userId = new mongoose.Types.ObjectId();
  const companyId = new mongoose.Types.ObjectId();

  it('requires at least one of company or lead on Task', async () => {
    const task = new Task({
      title: 'Follow up with buyer',
      assignedTo: userId,
      createdBy: userId,
      dueDate: new Date(Date.now() + 3600_000),
    });

    await expect(task.validate()).rejects.toThrow(/At least one of company or lead is required/);
  });

  it('validates a Task linked to a Company with canonical defaults', async () => {
    const task = new Task({
      title: 'Send proposal',
      company: companyId,
      assignedTo: userId,
      createdBy: userId,
      dueDate: new Date(Date.now() + 3600_000),
    });

    await expect(task.validate()).resolves.toBeUndefined();
    expect(task.status).toBe(TASK_STATUSES.PENDING);
    expect(task.priority).toBe(TASK_PRIORITIES.MEDIUM);
  });

  it('computes dynamic isOverdue and isDueSoon flags accurately', () => {
    const now = new Date('2026-12-04T12:00:00.000Z');

    expect(
      computeTaskTimingFlags(
        { status: TASK_STATUSES.PENDING, dueDate: new Date('2026-12-04T11:00:00.000Z') },
        now
      )
    ).toEqual({ isOverdue: true, isDueSoon: false });

    expect(
      computeTaskTimingFlags(
        { status: TASK_STATUSES.IN_PROGRESS, dueDate: new Date('2026-12-05T06:00:00.000Z') },
        now
      )
    ).toEqual({ isOverdue: false, isDueSoon: true });

    expect(
      computeTaskTimingFlags(
        { status: TASK_STATUSES.COMPLETED, dueDate: new Date('2026-12-04T11:00:00.000Z') },
        now
      )
    ).toEqual({ isOverdue: false, isDueSoon: false });
  });

  it('builds deterministic task_due_soon deduplicationKey', () => {
    const due = new Date('2026-12-05T10:30:00.000Z');
    expect(buildTaskDueSoonDeduplicationKey('abc123', due)).toBe(
      'task_due_soon:abc123:2026-12-05T10:30:00.000Z'
    );
  });

  it('validates Notification schema enum and required fields', async () => {
    const notification = new Notification({
      recipient: userId,
      type: NOTIFICATION_TYPES.TASK_DUE_SOON,
      title: 'Task due soon',
      message: 'Please follow up before tomorrow.',
    });

    await expect(notification.validate()).resolves.toBeUndefined();
    expect(notification.isRead).toBe(false);
    expect(notification.deduplicationKey).toBeUndefined();
  });
});
