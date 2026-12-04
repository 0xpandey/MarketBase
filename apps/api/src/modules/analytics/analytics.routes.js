import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { analyticsController } from './analytics.controller.js';
import {
  validateAnalyticsActivitiesQuery,
  validateAnalyticsRangeQuery,
} from './analytics.validation.js';

/**
 * Builds the `/api/v1/analytics` router.
 *
 * @param {{
 *   config: {
 *     jwtAccessSecret: string
 *   }
 * }} options
 * @returns {import('express').Router}
 */
export function createAnalyticsRoutes({ config }) {
  const router = Router();

  const authenticate = createAuthenticateMiddleware({
    jwtAccessSecret: config.jwtAccessSecret,
  });

  router.use(authenticate);
  router.use(requirePermission(PERMISSIONS.ANALYTICS_READ));

  router.get('/overview', validateAnalyticsRangeQuery, analyticsController.overview);
  router.get('/leads', validateAnalyticsRangeQuery, analyticsController.leads);
  router.get('/intent', validateAnalyticsRangeQuery, analyticsController.intent);
  router.get('/campaigns', validateAnalyticsRangeQuery, analyticsController.campaigns);
  router.get('/activities', validateAnalyticsActivitiesQuery, analyticsController.activities);

  return router;
}
