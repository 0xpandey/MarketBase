import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission, requireRole } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { USER_ROLES } from './user.model.js';
import { usersController } from './users.controller.js';
import {
  validateCreateUserBody,
  validateListUsersQuery,
  validateUpdateUserBody,
} from './users.validation.js';

/**
 * Builds the `/api/v1/users` router.
 *
 * @param {{
 *   config: {
 *     jwtAccessSecret: string,
 *     csrfSecret: string,
 *     authAllowedOrigins: string[]
 *   }
 * }} options
 * @returns {import('express').Router}
 */
export function createUserRoutes({ config }) {
  const router = Router();

  const authenticate = createAuthenticateMiddleware({
    jwtAccessSecret: config.jwtAccessSecret,
  });

  const csrfProtection = createCsrfProtectionMiddleware({
    csrfSecret: config.csrfSecret,
    allowedOrigins: config.authAllowedOrigins,
  });

  router.use(authenticate);

  router.get(
    '/',
    requireRole(USER_ROLES.ADMIN, USER_ROLES.SALES_MANAGER),
    validateListUsersQuery,
    usersController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.USERS_MANAGE),
    validateCreateUserBody,
    usersController.create
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.USERS_MANAGE),
    validateObjectIdParam('id'),
    validateUpdateUserBody,
    usersController.update
  );

  return router;
}
