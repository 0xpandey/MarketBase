import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { companiesController } from './companies.controller.js';
import {
  validateCreateCompanyBody,
  validateListCompaniesQuery,
  validateUpdateCompanyBody,
} from './companies.validation.js';

/**
 * Builds the `/api/v1/companies` router.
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
export function createCompanyRoutes({ config }) {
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
    requirePermission(PERMISSIONS.COMPANIES_READ),
    validateListCompaniesQuery,
    companiesController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.COMPANIES_CREATE),
    validateCreateCompanyBody,
    companiesController.create
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.COMPANIES_READ),
    validateObjectIdParam('id'),
    companiesController.getById
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.COMPANIES_UPDATE),
    validateObjectIdParam('id'),
    validateUpdateCompanyBody,
    companiesController.update
  );

  router.delete(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.COMPANIES_ARCHIVE),
    validateObjectIdParam('id'),
    companiesController.archive
  );

  return router;
}
