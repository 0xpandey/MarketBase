import { VALID_PERMISSIONS, hasPermission } from '../modules/auth/permissions.js';
import { VALID_USER_ROLES } from '../modules/users/user.model.js';
import { AppError } from '../shared/AppError.js';

const VALID_ROLE_SET = new Set(VALID_USER_ROLES);
const VALID_PERMISSION_SET = new Set(VALID_PERMISSIONS);

function assertAuthenticatedActiveUser(req) {
  if (!req.user || typeof req.user.id !== 'string' || !req.user.id) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  if (req.user.isActive !== true) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists.');
  }

  if (typeof req.user.role !== 'string' || !VALID_ROLE_SET.has(req.user.role)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
  }
}

/**
 * Enforces that the database-backed authenticated user holds one of `allowedRoles`.
 * Fail-closed: rejects unauthenticated requests with 401 and unauthorized roles with 403.
 *
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  if (allowedRoles.length === 0) {
    throw new Error('requireRole requires at least one valid role.');
  }

  for (const role of allowedRoles) {
    if (!VALID_ROLE_SET.has(role)) {
      throw new Error(`requireRole received unknown role "${role}".`);
    }
  }

  const allowedSet = new Set(allowedRoles);

  return (req, _res, next) => {
    try {
      assertAuthenticatedActiveUser(req);

      if (!allowedSet.has(req.user.role)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces that the database-backed authenticated user holds all `requiredPermissions`.
 * Default-deny: unknown roles or missing permissions are rejected with 403 FORBIDDEN.
 *
 * @param {...string} requiredPermissions
 */
export function requirePermission(...requiredPermissions) {
  if (requiredPermissions.length === 0) {
    throw new Error('requirePermission requires at least one valid permission.');
  }

  for (const permission of requiredPermissions) {
    if (!VALID_PERMISSION_SET.has(permission)) {
      throw new Error(`requirePermission received unknown permission "${permission}".`);
    }
  }

  return (req, _res, next) => {
    try {
      assertAuthenticatedActiveUser(req);

      const permitted = requiredPermissions.every((permission) =>
        hasPermission(req.user.role, permission)
      );

      if (!permitted) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
