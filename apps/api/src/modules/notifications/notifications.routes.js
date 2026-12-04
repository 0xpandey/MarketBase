import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { notificationsController } from './notifications.controller.js';
import { validateListNotificationsQuery } from './notifications.validation.js';

/**
 * Builds the `/api/v1/notifications` router.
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
export function createNotificationRoutes({ config }) {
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
    requirePermission(PERMISSIONS.NOTIFICATIONS_READ_OWN),
    validateListNotificationsQuery,
    notificationsController.list
  );

  router.get(
    '/unread-count',
    requirePermission(PERMISSIONS.NOTIFICATIONS_READ_OWN),
    notificationsController.unreadCount
  );

  router.patch(
    '/read-all',
    csrfProtection,
    requirePermission(PERMISSIONS.NOTIFICATIONS_READ_OWN),
    notificationsController.markAllRead
  );

  router.patch(
    '/:id/read',
    csrfProtection,
    requirePermission(PERMISSIONS.NOTIFICATIONS_READ_OWN),
    validateObjectIdParam('id'),
    notificationsController.markRead
  );

  return router;
}
