import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { USER_ROLES, VALID_USER_ROLES } from '../users/user.model.js';

const VALID_ROLE_SET = new Set(VALID_USER_ROLES);

function assertValidActor(user) {
  if (!user || typeof user.id !== 'string' || !user.id) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  if (user.isActive !== true) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists.');
  }

  if (typeof user.role !== 'string' || !VALID_ROLE_SET.has(user.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Access denied.');
  }

  assertValidObjectId(user.id, 'user.id');
}

function denyAccess({ notFoundOnDeny = false, notFoundMessage = 'Resource not found.' } = {}) {
  if (notFoundOnDeny) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', notFoundMessage);
  }
  throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource.');
}

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

/**
 * Returns a server-side MongoDB filter scoping Company queries to the caller's role.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @returns {Record<string, unknown>}
 */
export function buildCompanyScopeFilter(user) {
  assertValidActor(user);

  if (
    user.role === USER_ROLES.ADMIN ||
    user.role === USER_ROLES.SALES_MANAGER ||
    user.role === USER_ROLES.MARKETING_MANAGER
  ) {
    return {};
  }

  if (user.role === USER_ROLES.SALES_REP) {
    return { owner: toObjectId(user.id) };
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Returns a server-side MongoDB filter scoping Lead queries to the caller's role.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @returns {Record<string, unknown>}
 */
export function buildLeadScopeFilter(user) {
  assertValidActor(user);

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return {};
  }

  if (user.role === USER_ROLES.SALES_REP) {
    return { assignedTo: toObjectId(user.id) };
  }

  if (user.role === USER_ROLES.MARKETING_MANAGER) {
    return { campaign: { $ne: null } };
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Returns a server-side MongoDB filter scoping Task queries to the caller's role.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @returns {Record<string, unknown>}
 */
export function buildTaskScopeFilter(user) {
  assertValidActor(user);

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return {};
  }

  if (user.role === USER_ROLES.SALES_REP || user.role === USER_ROLES.MARKETING_MANAGER) {
    const uid = toObjectId(user.id);
    return { $or: [{ assignedTo: uid }, { createdBy: uid }] };
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Returns a server-side MongoDB filter scoping Notification queries strictly to `recipient`.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @returns {Record<string, unknown>}
 */
export function buildNotificationScopeFilter(user) {
  assertValidActor(user);
  return { recipient: toObjectId(user.id) };
}

/**
 * Enforces role and ownership rules for Company access.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown, owner?: unknown } | null} companyDoc
 * @param {{ action?: 'read' | 'update' | 'reassign_owner' | 'archive', notFoundOnDeny?: boolean }} [options]
 */
export function assertCompanyAccess(
  user,
  companyDoc,
  { action = 'read', notFoundOnDeny = false } = {}
) {
  assertValidActor(user);

  if (!companyDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Company not found.');
  }

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return;
  }

  if (user.role === USER_ROLES.MARKETING_MANAGER) {
    if (action === 'read') {
      return;
    }
    throw new AppError(403, 'FORBIDDEN', 'Marketing Managers have read-only access to companies.');
  }

  if (user.role === USER_ROLES.SALES_REP) {
    if (action === 'reassign_owner' || action === 'archive') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Sales Representatives cannot reassign company owners or archive companies.'
      );
    }

    if (String(companyDoc.owner) !== String(user.id)) {
      denyAccess({ notFoundOnDeny, notFoundMessage: 'Company not found.' });
    }
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Enforces company-boundary and role ownership for Contact access.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown, company?: unknown } | null} contactDoc
 * @param {{ _id?: unknown, owner?: unknown } | null} companyDoc
 * @param {{ action?: 'read' | 'write', notFoundOnDeny?: boolean }} [options]
 */
export function assertContactAccess(
  user,
  contactDoc,
  companyDoc,
  { action = 'read', notFoundOnDeny = false } = {}
) {
  assertValidActor(user);

  if (!contactDoc || !companyDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  if (String(contactDoc.company) !== String(companyDoc._id)) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return;
  }

  if (user.role === USER_ROLES.MARKETING_MANAGER) {
    if (action === 'read') {
      return;
    }
    throw new AppError(403, 'FORBIDDEN', 'Marketing Managers have read-only access to contacts.');
  }

  if (user.role === USER_ROLES.SALES_REP) {
    if (String(companyDoc.owner) !== String(user.id)) {
      denyAccess({ notFoundOnDeny, notFoundMessage: 'Contact not found.' });
    }
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Enforces role and ownership rules for Lead access.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown, assignedTo?: unknown, campaign?: unknown } | null} leadDoc
 * @param {{ action?: 'read' | 'update' | 'update_status' | 'attribute' | 'reassign' | 'archive', notFoundOnDeny?: boolean }} [options]
 */
export function assertLeadAccess(
  user,
  leadDoc,
  { action = 'read', notFoundOnDeny = false } = {}
) {
  assertValidActor(user);

  if (!leadDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Lead not found.');
  }

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return;
  }

  if (user.role === USER_ROLES.SALES_REP) {
    if (action === 'reassign' || action === 'archive' || action === 'attribute') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Sales Representatives cannot reassign, attribute, or archive leads.'
      );
    }

    if (String(leadDoc.assignedTo) !== String(user.id)) {
      denyAccess({ notFoundOnDeny, notFoundMessage: 'Lead not found.' });
    }
    return;
  }

  if (user.role === USER_ROLES.MARKETING_MANAGER) {
    if (action === 'attribute') {
      return;
    }

    if (action !== 'read') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Marketing Managers cannot modify or archive sales leads.'
      );
    }

    if (!leadDoc.campaign) {
      denyAccess({ notFoundOnDeny, notFoundMessage: 'Lead not found.' });
    }
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Enforces role rules for Campaign access.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown } | null} campaignDoc
 * @param {{ action?: 'read' | 'manage' }} [options]
 */
export function assertCampaignAccess(user, campaignDoc, { action = 'read' } = {}) {
  assertValidActor(user);

  if (!campaignDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign not found.');
  }

  if (action === 'read') {
    return;
  }

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.MARKETING_MANAGER) {
    return;
  }

  throw new AppError(
    403,
    'FORBIDDEN',
    'Only Admins and Marketing Managers can manage campaigns.'
  );
}

/**
 * Enforces role and ownership rules for Task access.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown, assignedTo?: unknown, createdBy?: unknown } | null} taskDoc
 * @param {{ action?: 'read' | 'update' | 'delete', notFoundOnDeny?: boolean }} [options]
 */
export function assertTaskAccess(
  user,
  taskDoc,
  { action = 'read', notFoundOnDeny = false } = {}
) {
  assertValidActor(user);

  if (!taskDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Task not found.');
  }

  if (user.role === USER_ROLES.ADMIN || user.role === USER_ROLES.SALES_MANAGER) {
    return;
  }

  if (user.role === USER_ROLES.SALES_REP || user.role === USER_ROLES.MARKETING_MANAGER) {
    const isCreator = String(taskDoc.createdBy) === String(user.id);
    const isAssignee = String(taskDoc.assignedTo) === String(user.id);

    if (action === 'delete') {
      if (!isCreator) {
        denyAccess({ notFoundOnDeny, notFoundMessage: 'Task not found.' });
      }
      return;
    }

    if (!isCreator && !isAssignee) {
      denyAccess({ notFoundOnDeny, notFoundMessage: 'Task not found.' });
    }
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'Access denied.');
}

/**
 * Enforces strict recipient-only access to Notifications across all roles.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {{ _id?: unknown, recipient?: unknown } | null} notificationDoc
 * @param {{ notFoundOnDeny?: boolean }} [options]
 */
export function assertNotificationAccess(
  user,
  notificationDoc,
  { notFoundOnDeny = true } = {}
) {
  assertValidActor(user);

  if (!notificationDoc) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Notification not found.');
  }

  if (String(notificationDoc.recipient) !== String(user.id)) {
    denyAccess({ notFoundOnDeny, notFoundMessage: 'Notification not found.' });
  }
}

/**
 * Rejects client-supplied privilege/ownership escalation fields when the caller lacks authority.
 *
 * @param {{ id: string, role: string, isActive: boolean }} user
 * @param {Record<string, unknown>} payload
 * @param {{ allowOwnerOverrideRoles?: string[] }} [options]
 */
export function assertNoOwnershipEscalation(
  user,
  payload,
  { allowOwnerOverrideRoles = [USER_ROLES.ADMIN, USER_ROLES.SALES_MANAGER] } = {}
) {
  assertValidActor(user);

  if (!payload || typeof payload !== 'object') {
    return;
  }

  const canOverride = allowOwnerOverrideRoles.includes(user.role);
  if (!canOverride) {
    if (
      Object.prototype.hasOwnProperty.call(payload, 'owner') &&
      String(payload.owner) !== String(user.id)
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You cannot assign resource ownership to another user.'
      );
    }

    if (
      Object.prototype.hasOwnProperty.call(payload, 'assignedTo') &&
      String(payload.assignedTo) !== String(user.id)
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You cannot assign this resource to another user.'
      );
    }
  }
}
