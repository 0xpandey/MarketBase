import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import {
  assertCompanyAccess,
  assertLeadAccess,
  assertTaskAccess,
  buildTaskScopeFilter,
} from '../auth/authorization.policy.js';
import { Company } from '../companies/company.model.js';
import { Lead } from '../leads/lead.model.js';
import { USER_ROLES, User } from '../users/user.model.js';
import { TASK_STATUSES, Task } from './task.model.js';
import { ALLOWED_TASK_SORT_FIELDS } from './tasks.validation.js';

export const DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

function toObjectId(id) {
  return new mongoose.Types.ObjectId(String(id));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isBroadTaskRole(role) {
  return role === USER_ROLES.ADMIN || role === USER_ROLES.SALES_MANAGER;
}

/**
 * Dynamically computes `isOverdue` and `isDueSoon` flags without persisting stale flags.
 *
 * @param {{ status: string, dueDate: Date | string }} task
 * @param {Date} [now]
 */
export function computeTaskTimingFlags(task, now = new Date()) {
  const nowMs = now.getTime();
  const dueMs = new Date(task.dueDate).getTime();
  const isCompleted = task.status === TASK_STATUSES.COMPLETED;
  return {
    isOverdue: !isCompleted && Number.isFinite(dueMs) && dueMs < nowMs,
    isDueSoon:
      !isCompleted &&
      Number.isFinite(dueMs) &&
      dueMs >= nowMs &&
      dueMs <= nowMs + DUE_SOON_WINDOW_MS,
  };
}

async function resolveActiveAssignee(userId) {
  const user = await User.findOne({ _id: userId, isActive: true })
    .select('_id name email role isActive')
    .lean();
  if (!user) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Assigned user must be an active user.', [
      { field: 'assignedTo', message: 'Active user not found.' },
    ]);
  }
  return user;
}

async function resolveAuthorizedCompany(actor, companyId) {
  const company = await Company.findOne({
    _id: companyId,
    isArchived: { $ne: true },
  })
    .select('_id name owner status intentScore intentLevel')
    .lean();
  if (!company) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Company not found.');
  }
  assertCompanyAccess(actor, company, { action: 'read', notFoundOnDeny: false });
  return company;
}

async function resolveAuthorizedLead(actor, leadId) {
  const lead = await Lead.findOne({
    _id: leadId,
    isArchived: { $ne: true },
  })
    .select('_id title status company assignedTo campaign')
    .lean();
  if (!lead) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Lead not found.');
  }
  assertLeadAccess(actor, lead, { action: 'read', notFoundOnDeny: false });
  return lead;
}

function assertConsistentCompanyAndLead(companyDoc, leadDoc) {
  if (
    companyDoc &&
    leadDoc &&
    leadDoc.company &&
    String(leadDoc.company) !== String(companyDoc._id)
  ) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Selected lead does not belong to the selected company.',
      [{ field: 'lead', message: 'Lead belongs to a different company.' }]
    );
  }
}

async function enrichTasks(rawTasks, now = new Date()) {
  if (!rawTasks.length) {
    return [];
  }

  const userIds = new Set();
  const companyIds = new Set();
  const leadIds = new Set();

  for (const task of rawTasks) {
    if (task.assignedTo) userIds.add(String(task.assignedTo));
    if (task.createdBy) userIds.add(String(task.createdBy));
    if (task.company) companyIds.add(String(task.company));
    if (task.lead) leadIds.add(String(task.lead));
  }

  const [users, companies, leads] = await Promise.all([
    userIds.size
      ? User.find({ _id: { $in: [...userIds] } })
          .select('_id name email role')
          .lean()
      : [],
    companyIds.size
      ? Company.find({ _id: { $in: [...companyIds] } })
          .select('_id name status intentLevel')
          .lean()
      : [],
    leadIds.size
      ? Lead.find({ _id: { $in: [...leadIds] } })
          .select('_id title status company')
          .lean()
      : [],
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const companyMap = new Map(companies.map((c) => [String(c._id), c]));
  const leadMap = new Map(leads.map((l) => [String(l._id), l]));

  return rawTasks.map((task) => {
    const plain = typeof task.toJSON === 'function' ? task.toJSON() : { ...task };
    delete plain.__v;
    return {
      ...plain,
      ...computeTaskTimingFlags(plain, now),
      assignedToSummary: plain.assignedTo ? userMap.get(String(plain.assignedTo)) || null : null,
      createdBySummary: plain.createdBy ? userMap.get(String(plain.createdBy)) || null : null,
      companySummary: plain.company ? companyMap.get(String(plain.company)) || null : null,
      leadSummary: plain.lead ? leadMap.get(String(plain.lead)) || null : null,
    };
  });
}

/**
 * Lists authorized tasks with pagination, dynamic overdue/dueSoon filters, and safe sorting.
 */
export async function listTasks(actor, query) {
  const scopeFilter = buildTaskScopeFilter(actor);
  const now = new Date();
  const andConditions = [{ isArchived: { $ne: true } }, scopeFilter];

  if (query.assignedTo !== undefined) {
    if (!isBroadTaskRole(actor.role) && String(query.assignedTo) !== String(actor.id)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to filter tasks by another user.'
      );
    }
    andConditions.push({ assignedTo: toObjectId(query.assignedTo) });
  }

  if (query.status !== undefined) {
    andConditions.push({ status: query.status });
  }
  if (query.priority !== undefined) {
    andConditions.push({ priority: query.priority });
  }
  if (query.company !== undefined) {
    andConditions.push({ company: toObjectId(query.company) });
  }
  if (query.lead !== undefined) {
    andConditions.push({ lead: toObjectId(query.lead) });
  }

  if (query.overdue === true) {
    andConditions.push({
      status: { $ne: TASK_STATUSES.COMPLETED },
      dueDate: { $lt: now },
    });
  } else if (query.overdue === false) {
    andConditions.push({
      $or: [{ status: TASK_STATUSES.COMPLETED }, { dueDate: { $gte: now } }],
    });
  }

  if (query.dueSoon === true) {
    const windowEnd = new Date(now.getTime() + DUE_SOON_WINDOW_MS);
    andConditions.push({
      status: { $ne: TASK_STATUSES.COMPLETED },
      dueDate: { $gte: now, $lte: windowEnd },
    });
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({
      $or: [{ title: regex }, { description: regex }],
    });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const sortSpec = ALLOWED_TASK_SORT_FIELDS[query.sort] || ALLOWED_TASK_SORT_FIELDS.dueDate;
  const skip = (query.page - 1) * query.limit;

  const [rawTasks, total] = await Promise.all([
    Task.find(filter).sort(sortSpec).skip(skip).limit(query.limit).lean(),
    Task.countDocuments(filter),
  ]);

  const tasks = await enrichTasks(rawTasks, now);

  return {
    data: { tasks },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/**
 * Retrieves a single authorized task by ID.
 */
export async function getTaskById(actor, taskId) {
  const task = await Task.findOne({ _id: taskId, isArchived: { $ne: true } }).lean();
  assertTaskAccess(actor, task, { action: 'read', notFoundOnDeny: true });
  const [enriched] = await enrichTasks([task]);
  return enriched;
}

/**
 * Creates a new task with backend-authoritative `createdBy`, assignee checks,
 * and Company/Lead authorization + consistency validation.
 */
export async function createTask(actor, payload) {
  let targetAssignedTo = actor.id;
  if (payload.assignedTo !== undefined) {
    if (!isBroadTaskRole(actor.role) && String(payload.assignedTo) !== String(actor.id)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to assign tasks to other users.'
      );
    }
    targetAssignedTo = payload.assignedTo;
  }

  await resolveActiveAssignee(targetAssignedTo);

  const [companyDoc, leadDoc] = await Promise.all([
    payload.company ? resolveAuthorizedCompany(actor, payload.company) : null,
    payload.lead ? resolveAuthorizedLead(actor, payload.lead) : null,
  ]);

  assertConsistentCompanyAndLead(companyDoc, leadDoc);

  const created = await Task.create({
    title: payload.title,
    description: payload.description ?? '',
    assignedTo: targetAssignedTo,
    createdBy: actor.id,
    company: companyDoc ? companyDoc._id : null,
    lead: leadDoc ? leadDoc._id : null,
    dueDate: payload.dueDate,
    priority: payload.priority,
    status: TASK_STATUSES.PENDING,
  });

  const [enriched] = await enrichTasks([created]);
  return enriched;
}

/**
 * Updates an authorized task while preserving creator integrity and relationship boundaries.
 */
export async function updateTask(actor, taskId, payload) {
  const task = await Task.findOne({ _id: taskId, isArchived: { $ne: true } });
  assertTaskAccess(actor, task, { action: 'update', notFoundOnDeny: true });

  if (payload.assignedTo !== undefined && String(payload.assignedTo) !== String(task.assignedTo)) {
    if (!isBroadTaskRole(actor.role)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to reassign tasks to other users.'
      );
    }
    await resolveActiveAssignee(payload.assignedTo);
    task.assignedTo = payload.assignedTo;
  }

  const nextCompanyId =
    payload.company !== undefined ? payload.company : task.company ? String(task.company) : null;
  const nextLeadId =
    payload.lead !== undefined ? payload.lead : task.lead ? String(task.lead) : null;

  if (!nextCompanyId && !nextLeadId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At least one of company or lead is required.', [
      { field: 'company', message: 'Task must remain linked to a company or a lead.' },
    ]);
  }

  let companyDoc = null;
  let leadDoc = null;

  if (payload.company !== undefined || payload.lead !== undefined) {
    [companyDoc, leadDoc] = await Promise.all([
      nextCompanyId ? resolveAuthorizedCompany(actor, nextCompanyId) : null,
      nextLeadId ? resolveAuthorizedLead(actor, nextLeadId) : null,
    ]);
    assertConsistentCompanyAndLead(companyDoc, leadDoc);
  }

  if (payload.company !== undefined) {
    task.company = payload.company;
  }
  if (payload.lead !== undefined) {
    task.lead = payload.lead;
  }
  if (payload.title !== undefined) {
    task.title = payload.title;
  }
  if (payload.description !== undefined) {
    task.description = payload.description;
  }
  if (payload.dueDate !== undefined) {
    task.dueDate = payload.dueDate;
  }
  if (payload.priority !== undefined) {
    task.priority = payload.priority;
  }
  if (payload.status !== undefined) {
    task.status = payload.status;
    if (payload.status === TASK_STATUSES.COMPLETED) {
      task.completedAt = task.completedAt || new Date();
    } else {
      task.completedAt = null;
    }
  }

  await task.save();
  const [enriched] = await enrichTasks([task]);
  return enriched;
}

/**
 * Marks an authorized task as completed.
 */
export async function completeTask(actor, taskId) {
  const task = await Task.findOne({ _id: taskId, isArchived: { $ne: true } });
  assertTaskAccess(actor, task, { action: 'update', notFoundOnDeny: true });

  if (task.status !== TASK_STATUSES.COMPLETED) {
    task.status = TASK_STATUSES.COMPLETED;
    task.completedAt = new Date();
    await task.save();
  }

  const [enriched] = await enrichTasks([task]);
  return enriched;
}

/**
 * Soft-archives/deletes an authorized task (Admin, Sales Manager, or Creator).
 */
export async function deleteTask(actor, taskId) {
  const task = await Task.findOne({ _id: taskId, isArchived: { $ne: true } });
  assertTaskAccess(actor, task, { action: 'delete', notFoundOnDeny: true });

  task.isArchived = true;
  await task.save();
  return { deleted: true, id: String(task._id) };
}
