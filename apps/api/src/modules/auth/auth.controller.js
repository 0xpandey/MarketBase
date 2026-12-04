import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  ACCESS_TOKEN_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  getAccessTokenClearCookieOptions,
  getAccessTokenCookieOptions,
  getCsrfCookieOptions,
} from './auth.cookies.js';
import { loginWithEmailAndPassword } from './auth.service.js';
import { generateCsrfToken } from './csrf.utils.js';

/**
 * Creates auth HTTP controllers bound to validated runtime configuration.
 *
 * @param {{
 *   isProduction: boolean,
 *   jwtAccessSecret: string,
 *   jwtAccessExpiresInSeconds: number,
 *   csrfSecret: string
 * }} config
 */
export function createAuthController(config) {
  const getCsrfToken = asyncHandler(async (_req, res) => {
    const csrfToken = generateCsrfToken(config.csrfSecret);
    res.cookie(
      CSRF_COOKIE_NAME,
      csrfToken,
      getCsrfCookieOptions({ isProduction: config.isProduction })
    );

    return sendSuccess(res, 200, { csrfToken });
  });

  const login = asyncHandler(async (req, res) => {
    const { user, accessToken } = await loginWithEmailAndPassword(req.validatedBody, {
      jwtAccessSecret: config.jwtAccessSecret,
      jwtAccessExpiresInSeconds: config.jwtAccessExpiresInSeconds,
    });

    res.cookie(
      ACCESS_TOKEN_COOKIE_NAME,
      accessToken,
      getAccessTokenCookieOptions({
        isProduction: config.isProduction,
        maxAgeMs: config.jwtAccessExpiresInSeconds * 1000,
      })
    );

    const csrfToken = generateCsrfToken(config.csrfSecret);
    res.cookie(
      CSRF_COOKIE_NAME,
      csrfToken,
      getCsrfCookieOptions({ isProduction: config.isProduction })
    );

    return sendSuccess(res, 200, { user });
  });

  const logout = asyncHandler(async (_req, res) => {
    res.clearCookie(
      ACCESS_TOKEN_COOKIE_NAME,
      getAccessTokenClearCookieOptions({ isProduction: config.isProduction })
    );

    return res.status(204).send();
  });

  const getMe = asyncHandler(async (req, res) => {
    return sendSuccess(res, 200, { user: req.user });
  });

  return {
    getCsrfToken,
    login,
    logout,
    getMe,
  };
}
