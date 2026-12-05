import crypto from 'node:crypto';
import { AppError } from '../../shared/AppError.js';
import { runInTransaction } from '../../shared/transaction.js';
import { User } from '../users/user.model.js';
import { signAccessToken } from './jwt.utils.js';
import { hashPassword, verifyPassword } from './password.utils.js';
import {
  REFRESH_TOKEN_REVOCATION_REASONS,
  RefreshToken,
} from './refreshToken.model.js';
import {
  generateOpaqueRefreshToken,
  hashRefreshToken,
  isValidOpaqueRefreshTokenFormat,
} from './refreshToken.utils.js';

// Precomputed dummy bcrypt hash (cost 12) used to keep timing consistent when email is not found.
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6z8k4rQv0jR5G8y6fK9X8B1c2d3e4fG';

function sanitizeClientMeta({ ip, userAgent } = {}) {
  const createdByIp =
    typeof ip === 'string' && ip.trim() ? ip.trim().slice(0, 45) : undefined;
  const cleanUserAgent =
    typeof userAgent === 'string' && userAgent.trim()
      ? userAgent.trim().slice(0, 512)
      : undefined;

  return { createdByIp, userAgent: cleanUserAgent };
}

/**
 * Authenticates a user by normalized email and password, updates `lastLoginAt`,
 * persists a hashed opaque refresh token inside a transaction, and issues an access token.
 *
 * @param {{ email: string, password: string, ip?: string, userAgent?: string }} credentials
 * @param {{
 *   jwtAccessSecret: string,
 *   jwtAccessExpiresInSeconds: number,
 *   jwtRefreshExpiresInSeconds: number
 * }} config
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function loginWithEmailAndPassword(
  { email, password, ip, userAgent },
  { jwtAccessSecret, jwtAccessExpiresInSeconds, jwtRefreshExpiresInSeconds }
) {
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await verifyPassword(password, DUMMY_BCRYPT_HASH);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const passwordMatches = await verifyPassword(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (!user.isActive) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'Account is deactivated. Please contact an administrator.'
    );
  }

  const now = new Date();
  // Ensure new access tokens issued immediately after a password change never share
  // the exact same Unix second as `passwordChangedAt`, preserving the fail-closed
  // `decoded.iat <= changedAtSec` policy in `authenticate.js`.
  if (user.passwordChangedAt) {
    const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
    const currentSec = Math.floor(Date.now() / 1000);
    if (currentSec <= changedAtSec) {
      const waitMs = (changedAtSec + 1) * 1000 - Date.now() + 5;
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }

  const issuedAt = new Date();
  const rawRefreshToken = generateOpaqueRefreshToken();
  const refreshTokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(issuedAt.getTime() + jwtRefreshExpiresInSeconds * 1000);
  const meta = sanitizeClientMeta({ ip, userAgent });

  user.lastLoginAt = issuedAt;

  await runInTransaction(async (session) => {
    await user.save({ session });
    await RefreshToken.create(
      [
        {
          user: user._id,
          tokenHash: refreshTokenHash,
          familyId,
          expiresAt,
          ...meta,
        },
      ],
      { session }
    );
  });

  const accessToken = signAccessToken(
    { sub: String(user._id), role: user.role },
    {
      secret: jwtAccessSecret,
      expiresInSeconds: jwtAccessExpiresInSeconds,
    }
  );

  return {
    user: user.toJSON(),
    accessToken,
    refreshToken: rawRefreshToken,
  };
}

/**
 * Atomically rotates an opaque refresh token inside a MongoDB transaction.
 * Enforces zero-grace-period reuse detection: replaying a revoked/rotated token
 * revokes all active tokens in its `familyId` before rejecting with 401.
 *
 * @param {{ rawRefreshToken?: unknown, ip?: string, userAgent?: string }} input
 * @param {{
 *   jwtAccessSecret: string,
 *   jwtAccessExpiresInSeconds: number,
 *   jwtRefreshExpiresInSeconds: number
 * }} config
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function refreshAuthSession(
  { rawRefreshToken, ip, userAgent },
  { jwtAccessSecret, jwtAccessExpiresInSeconds, jwtRefreshExpiresInSeconds }
) {
  if (!isValidOpaqueRefreshTokenFormat(rawRefreshToken)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing refresh token.');
  }

  const incomingHash = hashRefreshToken(rawRefreshToken);
  const nextRawRefreshToken = generateOpaqueRefreshToken();
  const nextTokenHash = hashRefreshToken(nextRawRefreshToken);
  const meta = sanitizeClientMeta({ ip, userAgent });
  const now = new Date();

  const outcome = await runInTransaction(async (session) => {
    const rotatedToken = await RefreshToken.findOneAndUpdate(
      {
        tokenHash: incomingHash,
        isRevoked: false,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          isRevoked: true,
          revokedAt: now,
          revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.ROTATED,
          replacedByTokenHash: nextTokenHash,
        },
      },
      {
        returnDocument: 'before',
        session,
      }
    );

    if (!rotatedToken) {
      const existingToken = await RefreshToken.findOne({ tokenHash: incomingHash }).session(
        session
      );

      if (existingToken && existingToken.isRevoked) {
        await RefreshToken.updateMany(
          { familyId: existingToken.familyId, isRevoked: false },
          {
            $set: {
              isRevoked: true,
              revokedAt: now,
              revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.REUSE_DETECTED,
            },
          },
          { session }
        );
        return { status: 'REUSE_DETECTED' };
      }

      return { status: 'INVALID_OR_EXPIRED' };
    }

    const user = await User.findById(rotatedToken.user).session(session);
    if (!user || !user.isActive) {
      await RefreshToken.updateMany(
        { familyId: rotatedToken.familyId, isRevoked: false },
        {
          $set: {
            isRevoked: true,
            revokedAt: now,
            revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.ACCOUNT_DEACTIVATED,
          },
        },
        { session }
      );
      return { status: 'USER_INACTIVE' };
    }

    if (user.passwordChangedAt && rotatedToken.createdAt < user.passwordChangedAt) {
      await RefreshToken.updateMany(
        { familyId: rotatedToken.familyId, isRevoked: false },
        {
          $set: {
            isRevoked: true,
            revokedAt: now,
            revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.PASSWORD_CHANGE,
          },
        },
        { session }
      );
      return { status: 'PASSWORD_CHANGED' };
    }

    const nextExpiresAt = new Date(now.getTime() + jwtRefreshExpiresInSeconds * 1000);
    await RefreshToken.create(
      [
        {
          user: user._id,
          tokenHash: nextTokenHash,
          familyId: rotatedToken.familyId,
          expiresAt: nextExpiresAt,
          ...meta,
        },
      ],
      { session }
    );

    const accessToken = signAccessToken(
      { sub: String(user._id), role: user.role },
      {
        secret: jwtAccessSecret,
        expiresInSeconds: jwtAccessExpiresInSeconds,
      }
    );

    return {
      status: 'OK',
      user: user.toJSON(),
      accessToken,
      refreshToken: nextRawRefreshToken,
    };
  });

  if (outcome.status === 'REUSE_DETECTED') {
    throw new AppError(
      401,
      'TOKEN_REUSE_DETECTED',
      'Refresh token reuse detected. Session family revoked.'
    );
  }

  if (outcome.status === 'PASSWORD_CHANGED') {
    throw new AppError(
      401,
      'TOKEN_INVALIDATED',
      'Session is no longer valid. Please sign in again.'
    );
  }

  if (outcome.status !== 'OK') {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired refresh token.');
  }

  return {
    user: outcome.user,
    accessToken: outcome.accessToken,
    refreshToken: outcome.refreshToken,
  };
}

/**
 * Revokes the presented refresh token (if valid format and active) on logout.
 * Never throws on missing/expired/invalid tokens so logout always clears cookies cleanly.
 *
 * @param {{ rawRefreshToken?: unknown }} input
 * @returns {Promise<void>}
 */
export async function logoutSession({ rawRefreshToken } = {}) {
  if (!isValidOpaqueRefreshTokenFormat(rawRefreshToken)) {
    return;
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, isRevoked: false },
    {
      $set: {
        isRevoked: true,
        revokedAt: new Date(),
        revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.LOGOUT,
      },
    }
  );
}

/**
 * Changes the authenticated user's password, updates `passwordChangedAt`, and
 * atomically revokes all active refresh token families for that user.
 *
 * @param {{ userId: string, currentPassword: string, newPassword: string }} input
 * @returns {Promise<{ message: string, requiresReauthentication: boolean }>}
 */
export async function changePassword({ userId, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists.');
  }

  const currentMatches = await verifyPassword(currentPassword, user.passwordHash);
  if (!currentMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  }

  if (newPassword === currentPassword) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'New password must be different from your current password.',
      [
        {
          field: 'newPassword',
          message: 'New password must be different from your current password.',
        },
      ]
    );
  }

  const newPasswordHash = await hashPassword(newPassword);

  await runInTransaction(async (session) => {
    const changedAt = new Date();
    const updatedUser = await User.findOneAndUpdate(
      { _id: user._id, isActive: true },
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: changedAt,
        },
      },
      { returnDocument: 'after', session }
    );

    if (!updatedUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists.');
    }

    await RefreshToken.updateMany(
      { user: user._id, isRevoked: false },
      {
        $set: {
          isRevoked: true,
          revokedAt: changedAt,
          revokedReason: REFRESH_TOKEN_REVOCATION_REASONS.PASSWORD_CHANGE,
        },
      },
      { session }
    );
  });

  return {
    message: 'Password updated successfully. Please sign in again.',
    requiresReauthentication: true,
  };
}
