import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { tasksController } from './tasks.controller.js';
import {
  validateCreateTaskBody,
  validateListTasksQuery,
  validateUpdateTaskBody,
} from './tasks.validation.js';

/**
 * Builds the `/api/v1/tasks` router.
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
export function createTaskRoutes({ config }) {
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
    requirePermission(PERMISSIONS.TASKS_READ),
    validateListTasksQuery,
    tasksController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.TASKS_CREATE),
    validateCreateTaskBody,
    tasksController.create
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.TASKS_READ),
    validateObjectIdParam('id'),
    tasksController.getById
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.TASKS_UPDATE),
    validateObjectIdParam('id'),
    validateUpdateTaskBody,
    tasksController.update
  );

  router.patch(
    '/:id/complete',
    csrfProtection,
    requirePermission(PERMISSIONS.TASKS_UPDATE),
    validateObjectIdParam('id'),
    tasksController.complete
  );

  router.delete(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.TASKS_DELETE),
    validateObjectIdParam('id'),
    tasksController.remove
  );

  return router;
}
