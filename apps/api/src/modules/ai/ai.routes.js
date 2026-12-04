import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { createCsrfProtectionMiddleware } from '../../middleware/csrf.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { PERMISSIONS } from '../auth/permissions.js';
import { createAiController } from './ai.controller.js';
import { validateAiQueryBody } from './ai.validation.js';

const AI_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AI_RATE_LIMIT_MAX = 20;

/**
 * Builds the `/api/v1/ai` router.
 *
 * @param {{
 *   config: {
 *     jwtAccessSecret: string,
 *     csrfSecret: string,
 *     authAllowedOrigins: string[],
 *     aiProvider?: string,
 *     ollamaBaseUrl?: string,
 *     ollamaModel?: string,
 *     aiTimeoutMs?: number,
 *     aiMaxRetries?: number
 *   }
 * }} options
 * @returns {import('express').Router}
 */
export function createAiRoutes({ config }) {
  const router = Router();

  const authenticate = createAuthenticateMiddleware({
    jwtAccessSecret: config.jwtAccessSecret,
  });

  const csrfProtection = createCsrfProtectionMiddleware({
    csrfSecret: config.csrfSecret,
    allowedOrigins: config.authAllowedOrigins,
  });

  const aiRateLimiter = createRateLimiter({
    windowMs: AI_RATE_LIMIT_WINDOW_MS,
    max: AI_RATE_LIMIT_MAX,
    message: 'Too many AI queries. Please try again in a few minutes.',
    keyGenerator: (req) => (req.user?.id ? `ai:${req.user.id}` : `ai:${req.ip || 'unknown'}`),
  });

  const aiController = createAiController({ config });

  router.use(authenticate);
  router.post(
    '/query',
    csrfProtection,
    requirePermission(PERMISSIONS.AI_QUERY),
    aiRateLimiter,
    validateAiQueryBody,
    aiController.query
  );

  return router;
}
