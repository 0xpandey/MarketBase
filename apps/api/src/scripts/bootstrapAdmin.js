import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB, disconnectDB } from '../config/db.js';
import { initEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { hashPassword, validatePassword } from '../modules/auth/password.utils.js';
import { USER_ROLES, User } from '../modules/users/user.model.js';
import { AppError } from '../shared/AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates required bootstrap Admin credentials from environment variables.
 * Never provides default credentials and never includes secrets in error messages.
 *
 * @param {Record<string, string|undefined>} [rawEnv]
 * @returns {{ name: string, email: string, password: string }}
 */
export function parseBootstrapAdminConfig(rawEnv = process.env) {
  const name = typeof rawEnv.BOOTSTRAP_ADMIN_NAME === 'string' ? rawEnv.BOOTSTRAP_ADMIN_NAME.trim() : '';
  if (!name || name.length > 100) {
    throw new AppError(
      400,
      'INVALID_BOOTSTRAP_CONFIG',
      'Missing or invalid BOOTSTRAP_ADMIN_NAME (must be 1-100 characters).'
    );
  }

  const email =
    typeof rawEnv.BOOTSTRAP_ADMIN_EMAIL === 'string'
      ? rawEnv.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase()
      : '';
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw new AppError(
      400,
      'INVALID_BOOTSTRAP_CONFIG',
      'Missing or invalid BOOTSTRAP_ADMIN_EMAIL (must be a valid email address).'
    );
  }

  const rawPassword = rawEnv.BOOTSTRAP_ADMIN_PASSWORD;
  if (typeof rawPassword !== 'string' || rawPassword.length === 0) {
    throw new AppError(
      400,
      'INVALID_BOOTSTRAP_CONFIG',
      'Missing required BOOTSTRAP_ADMIN_PASSWORD environment variable.'
    );
  }

  validatePassword(rawPassword);

  return {
    name,
    email,
    password: rawPassword,
  };
}

/**
 * Safely creates the initial Admin user if no Admin account exists yet.
 * Never overwrites or modifies an existing Admin account and never logs credentials.
 *
 * @param {{ rawEnv?: Record<string, string|undefined>, logger?: import('pino').Logger }} [options]
 * @returns {Promise<{ created: boolean, reason?: string, admin?: object }>}
 */
export async function runBootstrapAdmin({ rawEnv = process.env, logger } = {}) {
  const config = parseBootstrapAdminConfig(rawEnv);

  const existingAdmin = await User.exists({ role: USER_ROLES.ADMIN });
  if (existingAdmin) {
    if (logger) {
      logger.warn('Bootstrap aborted: an Admin account already exists.');
    }
    return {
      created: false,
      reason: 'ADMIN_ALREADY_EXISTS',
    };
  }

  const passwordHash = await hashPassword(config.password);

  const adminDoc = await User.create({
    name: config.name,
    email: config.email,
    passwordHash,
    role: USER_ROLES.ADMIN,
    isActive: true,
  });

  const admin = adminDoc.toJSON();

  if (logger) {
    logger.info(
      {
        adminId: String(admin._id),
        role: admin.role,
      },
      'Initial Admin account created successfully.'
    );
  }

  return {
    created: true,
    admin,
  };
}

const __filename = fileURLToPath(import.meta.url);
const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  let logger;
  try {
    const envConfig = initEnv();
    logger = createLogger(envConfig);
    await connectDB(envConfig.mongoUri, logger);
    const result = await runBootstrapAdmin({ rawEnv: process.env, logger });

    if (!result.created) {
      logger.info({ reason: result.reason }, 'No Admin account was created.');
    }
  } catch (err) {
    const safeMessage = err instanceof Error ? err.message : 'Bootstrap Admin failed.';
    if (logger) {
      logger.error({ code: err?.code || 'BOOTSTRAP_ERROR' }, safeMessage);
    } else {
      console.error(`Bootstrap Admin error: ${safeMessage}`);
    }
    process.exitCode = 1;
  } finally {
    await disconnectDB(logger);
  }
}
