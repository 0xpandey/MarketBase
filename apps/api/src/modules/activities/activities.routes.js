import { Router } from 'express';
import { createOriginCheckMiddleware } from '../../middleware/csrf.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { activitiesController } from './activities.controller.js';
import { validateIngestActivityBody } from './activities.validation.js';

/**
 * Builds the `/api/v1/activities` router (public ERP demo endpoints).
 *
 * @param {{
 *   config: {
 *     corsOrigins: string[]
 *   }
 * }} options
 * @returns {import('express').Router}
 */
export function createActivityRoutes({ config }) {
  const router = Router();

  const erpOriginCheck = createOriginCheckMiddleware(config.corsOrigins);

  const ingestRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many activity ingestion requests. Please slow down and try again.',
  });

  router.get('/demo-companies', erpOriginCheck, activitiesController.demoCompanies);

  router.post(
    '/ingest',
    erpOriginCheck,
    ingestRateLimiter,
    validateIngestActivityBody,
    activitiesController.ingest
  );

  return router;
}
