import mongoose from 'mongoose';
import { ACCESS_TOKEN_COOKIE_NAME } from '../modules/auth/auth.cookies.js';
import { verifyAccessToken } from '../modules/auth/jwt.utils.js';
import { User } from '../modules/users/user.model.js';
import { AppError } from '../shared/AppError.js';
import { asyncHandler } from '../shared/asyncHandler.js';

/**
 * Validates the `mp_access_token` HttpOnly cookie, loads the active user from MongoDB,
 * enforces normalized `iat >= passwordChangedAt`, and attaches `req.user`.
 * Never trusts client-supplied role or user identity headers/bodies.
 *
 * @param {{ jwtAccessSecret: string }} options
 */
export function createAuthenticateMiddleware({ jwtAccessSecret } = {}) {
  return asyncHandler(async (req, _res, next) => {
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE_NAME];
    if (typeof token !== 'string' || !token.trim()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const decoded = verifyAccessToken(token, { secret: jwtAccessSecret });

    if (!mongoose.isValidObjectId(decoded.sub)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token subject.');
    }

    const user = await User.findById(decoded.sub);
    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists.');
    }

    if (user.passwordChangedAt) {
      const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
      // Fail closed on same-second issuance (iat <= changedAtSec) so a token issued
      // in the same Unix second before a password change cannot remain valid.
      if (decoded.iat <= changedAtSec) {
        throw new AppError(
          401,
          'TOKEN_INVALIDATED',
          'Session is no longer valid. Please sign in again.'
        );
      }
    }

    req.user = Object.freeze({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
    });

    next();
  });
}
