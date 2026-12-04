import { AppError } from '../../shared/AppError.js';
import { User } from '../users/user.model.js';
import { signAccessToken } from './jwt.utils.js';
import { verifyPassword } from './password.utils.js';

// Precomputed dummy bcrypt hash (cost 12) used to keep timing consistent when email is not found.
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6z8k4rQv0jR5G8y6fK9X8B1c2d3e4fG';

/**
 * Authenticates a user by normalized email and password, updates `lastLoginAt`,
 * and issues a signed JWT access token.
 *
 * @param {{ email: string, password: string }} credentials
 * @param {{ jwtAccessSecret: string, jwtAccessExpiresInSeconds: number }} config
 * @returns {Promise<{ user: object, accessToken: string }>}
 */
export async function loginWithEmailAndPassword(
  { email, password },
  { jwtAccessSecret, jwtAccessExpiresInSeconds }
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

  user.lastLoginAt = new Date();
  await user.save();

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
  };
}
