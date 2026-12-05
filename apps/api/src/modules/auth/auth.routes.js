import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import {
  createCsrfProtectionMiddleware,
  createOriginCheckMiddleware,
} from '../../middleware/csrf.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { createAuthController } from './auth.controller.js';
import { validateChangePasswordBody, validateLoginBody } from './auth.validation.js';

const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_LIMIT_MAX = 10;

/**
 * Builds the `/api/v1/auth` router for Part 07B1 (csrf-token, login, logout, me).
 *
 * @param {{
 *   config: {
 *     isProduction: boolean,
 *     corsOrigins: string[],
 *     jwtAccessSecret: string,
 *     jwtAccessExpiresInSeconds: number,
 *     csrfSecret: string
 *   }
 * }} options
 * @returns {import('express').Router}
 */
export function createAuthRoutes({ config }) {
  if (!Array.isArray(config?.authAllowedOrigins) || config.authAllowedOrigins.length === 0) {
    throw new Error('createAuthRoutes requires a non-empty config.authAllowedOrigins allowlist.');
  }

  const router = Router();
  const controller = createAuthController(config);

  const originCheck = createOriginCheckMiddleware(config.authAllowedOrigins);
  const csrfProtection = createCsrfProtectionMiddleware({
    csrfSecret: config.csrfSecret,
    allowedOrigins: config.authAllowedOrigins,
  });
  const authenticate = createAuthenticateMiddleware({
    jwtAccessSecret: config.jwtAccessSecret,
  });
  const authRateLimitConfig = {
    windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
    max: LOGIN_RATE_LIMIT_MAX,
  };
  const loginRateLimiter = createRateLimiter({
    ...authRateLimitConfig,
    message: 'Too many login attempts. Please try again later.',
  });
  const refreshRateLimiter = createRateLimiter({
    ...authRateLimitConfig,
    message: 'Too many refresh attempts. Please try again later.',
  });
  const passwordChangeRateLimiter = createRateLimiter({
    ...authRateLimitConfig,
    message: 'Too many password change attempts. Please try again later.',
  });

  router.get('/csrf-token', originCheck, controller.getCsrfToken);
  router.post('/login', loginRateLimiter, csrfProtection, validateLoginBody, controller.login);
  router.post('/refresh', refreshRateLimiter, csrfProtection, controller.refresh);
  router.post('/logout', csrfProtection, controller.logout);
  router.get('/me', authenticate, controller.getMe);
  router.patch(
    '/password',
    passwordChangeRateLimiter,
    csrfProtection,
    authenticate,
    validateChangePasswordBody,
    controller.changePassword
  );

  return router;
}
