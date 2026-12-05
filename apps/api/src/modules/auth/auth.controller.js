import { asyncHandler } from '../../shared/asyncHandler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  ACCESS_TOKEN_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
  getAccessTokenClearCookieOptions,
  getAccessTokenCookieOptions,
  getCsrfCookieOptions,
  getRefreshTokenClearCookieOptions,
  getRefreshTokenCookieOptions,
} from './auth.cookies.js';
import {
  changePassword as changeUserPassword,
  loginWithEmailAndPassword,
  logoutSession,
  refreshAuthSession,
} from './auth.service.js';
import { generateCsrfToken } from './csrf.utils.js';

/**
 * Creates auth HTTP controllers bound to validated runtime configuration.
 *
 * @param {{
 *   isProduction: boolean,
 *   jwtAccessSecret: string,
 *   jwtAccessExpiresInSeconds: number,
 *   jwtRefreshExpiresInSeconds: number,
 *   csrfSecret: string
 * }} config
 */
export function createAuthController(config) {
  function setAuthCookies(res, { accessToken, refreshToken }) {
    res.cookie(
      ACCESS_TOKEN_COOKIE_NAME,
      accessToken,
      getAccessTokenCookieOptions({
        isProduction: config.isProduction,
        maxAgeMs: config.jwtAccessExpiresInSeconds * 1000,
      })
    );

    res.cookie(
      REFRESH_TOKEN_COOKIE_NAME,
      refreshToken,
      getRefreshTokenCookieOptions({
        isProduction: config.isProduction,
        maxAgeMs: config.jwtRefreshExpiresInSeconds * 1000,
      })
    );

    const csrfToken = generateCsrfToken(config.csrfSecret);
    res.cookie(
      CSRF_COOKIE_NAME,
      csrfToken,
      getCsrfCookieOptions({ isProduction: config.isProduction })
    );
  }

  function clearAuthCookies(res) {
    res.clearCookie(
      ACCESS_TOKEN_COOKIE_NAME,
      getAccessTokenClearCookieOptions({ isProduction: config.isProduction })
    );
    res.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      getRefreshTokenClearCookieOptions({ isProduction: config.isProduction })
    );
  }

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
    const { user, accessToken, refreshToken } = await loginWithEmailAndPassword(
      {
        ...req.validatedBody,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      },
      {
        jwtAccessSecret: config.jwtAccessSecret,
        jwtAccessExpiresInSeconds: config.jwtAccessExpiresInSeconds,
        jwtRefreshExpiresInSeconds: config.jwtRefreshExpiresInSeconds,
      }
    );

    setAuthCookies(res, { accessToken, refreshToken });

    return sendSuccess(res, 200, { user });
  });

  const refresh = asyncHandler(async (req, res) => {
    const rawRefreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];

    try {
      const { user, accessToken, refreshToken } = await refreshAuthSession(
        {
          rawRefreshToken,
          ip: req.ip,
          userAgent: req.get('user-agent'),
        },
        {
          jwtAccessSecret: config.jwtAccessSecret,
          jwtAccessExpiresInSeconds: config.jwtAccessExpiresInSeconds,
          jwtRefreshExpiresInSeconds: config.jwtRefreshExpiresInSeconds,
        }
      );

      setAuthCookies(res, { accessToken, refreshToken });

      return sendSuccess(res, 200, { user });
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  });

  const logout = asyncHandler(async (req, res) => {
    const rawRefreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];
    await logoutSession({ rawRefreshToken });
    clearAuthCookies(res);

    return res.status(204).send();
  });

  const getMe = asyncHandler(async (req, res) => {
    return sendSuccess(res, 200, { user: req.user });
  });

  const changePassword = asyncHandler(async (req, res) => {
    const result = await changeUserPassword({
      userId: req.user.id,
      ...req.validatedBody,
    });
    clearAuthCookies(res);
    return sendSuccess(res, 200, result);
  });

  return {
    getCsrfToken,
    login,
    refresh,
    logout,
    getMe,
    changePassword,
  };
}
