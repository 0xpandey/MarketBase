import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { contactsController } from './contacts.controller.js';
import {
  validateCreateContactBody,
  validateListContactsQuery,
  validateUpdateContactBody,
} from './contacts.validation.js';

/**
 * Builds the `/api/v1/contacts` router.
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
export function createContactRoutes({ config }) {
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
    requirePermission(PERMISSIONS.CONTACTS_READ),
    validateListContactsQuery,
    contactsController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.CONTACTS_WRITE),
    validateCreateContactBody,
    contactsController.create
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.CONTACTS_WRITE),
    validateObjectIdParam('id'),
    validateUpdateContactBody,
    contactsController.update
  );

  router.patch(
    '/:id/primary',
    csrfProtection,
    requirePermission(PERMISSIONS.CONTACTS_WRITE),
    validateObjectIdParam('id'),
    contactsController.setPrimary
  );

  router.delete(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.CONTACTS_WRITE),
    validateObjectIdParam('id'),
    contactsController.archive
  );

  return router;
}
