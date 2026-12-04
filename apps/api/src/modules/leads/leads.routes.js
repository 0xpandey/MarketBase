import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { leadsController } from './leads.controller.js';
import {
  validateAttributeCampaignBody,
  validateCreateLeadBody,
  validateLeadStatusBody,
  validateLinkCompanyBody,
  validateListLeadsQuery,
  validateUpdateLeadBody,
} from './leads.validation.js';

/**
 * Builds the `/api/v1/leads` router.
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
export function createLeadRoutes({ config }) {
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
    requirePermission(PERMISSIONS.LEADS_READ),
    validateListLeadsQuery,
    leadsController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_CREATE),
    validateCreateLeadBody,
    leadsController.create
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.LEADS_READ),
    validateObjectIdParam('id'),
    leadsController.getById
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_UPDATE),
    validateObjectIdParam('id'),
    validateUpdateLeadBody,
    leadsController.update
  );

  router.patch(
    '/:id/status',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_UPDATE_STATUS),
    validateObjectIdParam('id'),
    validateLeadStatusBody,
    leadsController.updateStatus
  );

  router.patch(
    '/:id/link-company',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_UPDATE),
    validateObjectIdParam('id'),
    validateLinkCompanyBody,
    leadsController.linkCompany
  );

  router.patch(
    '/:id/campaign',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_ATTRIBUTE),
    validateObjectIdParam('id'),
    validateAttributeCampaignBody,
    leadsController.attributeCampaign
  );

  router.delete(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.LEADS_ARCHIVE),
    validateObjectIdParam('id'),
    leadsController.archive
  );

  return router;
}
