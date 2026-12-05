import { AppError } from '../../shared/AppError.js';
import { runInTransaction } from '../../shared/transaction.js';
import { hashPassword } from '../auth/password.utils.js';
import { PERMISSIONS, hasPermission } from '../auth/permissions.js';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from '../auth/refreshToken.model.js';
import { USER_ROLES, User } from './user.model.js';
import {
  ALLOWED_USER_SORT_FIELDS,
  SALES_REP_DIRECTORY_SORT_FIELDS,
} from './users.validation.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatAdminUser(doc) {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete plain.passwordHash;
  delete plain.__v;

  return {
    ...plain,
    id: String(plain._id),
    _id: String(plain._id),
  };
}

function formatSalesRepDirectoryUser(doc) {
  return {
    id: String(doc._id),
    _id: String(doc._id),
    name: doc.name,
    role: doc.role,
    isActive: doc.isActive,
  };
}

/**
 * Lists users according to the caller's RBAC permissions:
 * - Admin (`users:manage`): full paginated directory with search, role, and active filters.
 * - Sales Manager (`users:list_sales_reps`): active sales_rep directory only with minimal fields.
 * - All other roles: 403 FORBIDDEN.
 */
export async function listUsers(actor, query) {
  const canManageUsers = hasPermission(actor.role, PERMISSIONS.USERS_MANAGE);
  const canListSalesReps = hasPermission(actor.role, PERMISSIONS.USERS_LIST_SALES_REPS);

  if (!canManageUsers && !canListSalesReps) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to list users.');
  }

  const skip = (query.page - 1) * query.limit;

  if (canManageUsers) {
    const filter = {};
    if (query.role) {
      filter.role = query.role;
    }
    if (query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }
    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }

    const sortSpec = ALLOWED_USER_SORT_FIELDS[query.sort] || { createdAt: -1, _id: -1 };
    const [docs, total] = await Promise.all([
      User.find(filter).sort(sortSpec).skip(skip).limit(query.limit).lean(),
      User.countDocuments(filter),
    ]);

    return {
      data: {
        users: docs.map(formatAdminUser),
      },
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  // Sales Manager path (`users:list_sales_reps`): strictly active sales_rep directory, minimal fields.
  if (query.role !== undefined && query.role !== USER_ROLES.SALES_REP) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You only have permission to list active Sales Representatives.'
    );
  }

  if (query.isActive !== undefined && query.isActive !== true) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You only have permission to list active Sales Representatives.'
    );
  }

  if (query.sort && !SALES_REP_DIRECTORY_SORT_FIELDS.has(query.sort)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You do not have permission to sort users by that field.'
    );
  }

  const filter = {
    role: USER_ROLES.SALES_REP,
    isActive: true,
  };

  if (query.search) {
    filter.name = new RegExp(escapeRegex(query.search), 'i');
  }

  const sortSpec = ALLOWED_USER_SORT_FIELDS[query.sort] || { name: 1, _id: 1 };
  const [docs, total] = await Promise.all([
    User.find(filter)
      .select('_id name role isActive')
      .sort(sortSpec)
      .skip(skip)
      .limit(query.limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return {
    data: {
      users: docs.map(formatSalesRepDirectoryUser),
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

/**
 * Admin-only user provisioning. Never exposes passwordHash or auth metadata.
 */
export async function createUser({ name, email, password, role }) {
  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RESOURCE', 'A user with this email already exists.');
  }

  const passwordHash = await hashPassword(password);
  const created = await User.create({
    name,
    email,
    passwordHash,
    role,
    isActive: true,
  });

  return formatAdminUser(created);
}

/**
 * Admin-only role and activation update.
 * Uses a MongoDB transaction with active-Admin write locking to prevent concurrent
 * deactivation/demotion of the last active Admin, and revokes all refresh tokens
 * when `isActive` becomes `false`.
 */
export async function updateUser(targetUserId, updates) {
  return runInTransaction(async (session) => {
    const targetUser = await User.findById(targetUserId).session(session);
    if (!targetUser) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'User not found.');
    }

    const nextRole = updates.role !== undefined ? updates.role : targetUser.role;
    const nextIsActive =
      updates.isActive !== undefined ? updates.isActive : targetUser.isActive;

    const wasActiveAdmin =
      targetUser.role === USER_ROLES.ADMIN && targetUser.isActive === true;
    const willRemainActiveAdmin =
      nextRole === USER_ROLES.ADMIN && nextIsActive === true;

    if (wasActiveAdmin && !willRemainActiveAdmin) {
      // Touch all other active Admin documents inside the transaction so concurrent
      // demotion/deactivation requests serialize via WiredTiger WriteConflict retries.
      const otherActiveAdminsUpdate = await User.updateMany(
        {
          role: USER_ROLES.ADMIN,
          isActive: true,
          _id: { $ne: targetUser._id },
        },
        { $inc: { __v: 1 } },
        { session }
      );

      if (otherActiveAdminsUpdate.matchedCount === 0) {
        throw new AppError(
          409,
          'LAST_ADMIN_PROTECTED',
          'Cannot deactivate or demote the last active Admin.'
        );
      }
    }

    targetUser.role = nextRole;
    targetUser.isActive = nextIsActive;
    await targetUser.save({ session });

    if (nextIsActive === false) {
      await RefreshToken.updateMany(
        { user: targetUser._id, isRevoked: false },
        {
          $set: {
            isRevoked: true,
            revokedAt: new Date(),
            revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.ACCOUNT_DEACTIVATED,
          },
        },
        { session }
      );
    }

    return formatAdminUser(targetUser);
  });
}
