import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { validateObjectIdParam } from '../../shared/objectId.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { campaignsController } from './campaigns.controller.js';
import {
  validateAttributionCandidatesQuery,
  validateCampaignStatusBody,
  validateCreateCampaignBody,
  validateEnrollAccountsBody,
  validateListCampaignAccountsQuery,
  validateListCampaignsQuery,
  validateUpdateAccountStatusBody,
  validateUpdateCampaignBody,
} from './campaigns.validation.js';

/**
 * Builds the `/api/v1/campaigns` router.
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
export function createCampaignRoutes({ config }) {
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
    requirePermission(PERMISSIONS.CAMPAIGNS_READ),
    validateListCampaignsQuery,
    campaignsController.list
  );

  router.post(
    '/',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateCreateCampaignBody,
    campaignsController.create
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.CAMPAIGNS_READ),
    validateObjectIdParam('id'),
    campaignsController.getById
  );

  router.get(
    '/:id/metrics',
    requirePermission(PERMISSIONS.CAMPAIGNS_READ),
    validateObjectIdParam('id'),
    campaignsController.getMetrics
  );

  router.patch(
    '/:id',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateObjectIdParam('id'),
    validateUpdateCampaignBody,
    campaignsController.update
  );

  router.patch(
    '/:id/status',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateObjectIdParam('id'),
    validateCampaignStatusBody,
    campaignsController.updateStatus
  );

  router.get(
    '/:id/accounts',
    requirePermission(PERMISSIONS.CAMPAIGNS_READ),
    validateObjectIdParam('id'),
    validateListCampaignAccountsQuery,
    campaignsController.listAccounts
  );

  router.post(
    '/:id/accounts',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateObjectIdParam('id'),
    validateEnrollAccountsBody,
    campaignsController.enrollAccounts
  );

  router.patch(
    '/:id/accounts/:companyId',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateObjectIdParam('id'),
    validateObjectIdParam('companyId'),
    validateUpdateAccountStatusBody,
    campaignsController.updateAccountStatus
  );

  router.delete(
    '/:id/accounts/:companyId',
    csrfProtection,
    requirePermission(PERMISSIONS.CAMPAIGNS_MANAGE),
    validateObjectIdParam('id'),
    validateObjectIdParam('companyId'),
    campaignsController.removeAccount
  );

  router.get(
    '/:id/attribution-candidates',
    requirePermission(PERMISSIONS.LEADS_ATTRIBUTE),
    validateObjectIdParam('id'),
    validateAttributionCandidatesQuery,
    campaignsController.listAttributionCandidates
  );

  return router;
}
