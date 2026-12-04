import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, '../../.env');

const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);
const VALID_LOG_LEVELS = new Set(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);
const MIN_SECRET_LENGTH = 32;
const DURATION_MULTIPLIERS = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

/**
 * Extracts the database name from a MongoDB connection URI.
 *
 * @param {string} uri
 * @returns {string}
 */
function extractMongoDbName(uri) {
  try {
    const parsed = new URL(uri);
    return parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } catch {
    return '';
  }
}

/**
 * Validates a MongoDB URI format and, in test mode, enforces an isolated *_test database.
 *
 * @param {string|undefined} value
 * @param {string} varName
 * @param {{ requireTestSuffix?: boolean }} [options]
 * @returns {string}
 */
function validateMongoUri(value, varName, { requireTestSuffix = false } = {}) {
  if (!value || typeof value !== 'string' || !value.trim()) {
    throw new Error(
      `Missing required environment variable ${varName}. Check apps/api/.env against apps/api/.env.example.`
    );
  }

  const trimmed = value.trim();
  if (!/^mongodb(\+srv)?:\/\//.test(trimmed)) {
    throw new Error(
      `Invalid ${varName}: must be a valid MongoDB URI starting with "mongodb://" or "mongodb+srv://".`
    );
  }

  const dbName = extractMongoDbName(trimmed);
  if (!dbName) {
    throw new Error(`Invalid ${varName}: URI must include a target database name.`);
  }

  if (requireTestSuffix && !dbName.endsWith('_test')) {
    throw new Error(
      `Unsafe ${varName}: test database name "${dbName}" must end with "_test" to protect development data.`
    );
  }

  return trimmed;
}

/**
 * Validates and parses TCP port.
 *
 * @param {string|number|undefined} rawPort
 * @param {string} nodeEnv
 * @returns {number}
 */
function validatePort(rawPort, nodeEnv) {
  if (rawPort === undefined || rawPort === '') {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable PORT in production mode.');
    }
    return 5000;
  }

  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT "${rawPort}": must be an integer between 1 and 65535.`);
  }

  return parsed;
}

/**
 * Validates comma-separated CORS origins without allowing wildcards.
 *
 * @param {string|undefined} rawOrigins
 * @param {string} nodeEnv
 * @returns {string[]}
 */
function validateOriginList(rawOrigins, varName, nodeEnv, defaultOrigins) {
  let source = rawOrigins;
  if (source === undefined) {
    if (nodeEnv === 'production') {
      throw new Error(`Missing required environment variable ${varName} in production mode.`);
    }
    source = defaultOrigins;
  }

  if (typeof source !== 'string' || !source.trim()) {
    throw new Error(`Invalid ${varName}: must contain at least one valid origin URL.`);
  }

  const origins = source
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error(`Invalid ${varName}: must contain at least one valid origin URL.`);
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error(`Invalid ${varName}: wildcard "*" is prohibited when credentials are enabled.`);
    }

    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid ${varName} entry "${origin}": must be a valid http:// or https:// URL.`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid ${varName} entry "${origin}": protocol must be http: or https:.`);
    }

    if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error(
        `Invalid ${varName} entry "${origin}": origin must not include a path, query string, or hash.`
      );
    }
  }

  return origins;
}

/**
 * Validates a cryptographic secret from environment variables.
 * Never logs or echoes the secret value.
 *
 * @param {string|undefined} rawSecret
 * @param {string} varName
 * @param {{ required?: boolean }} [options]
 * @returns {string|undefined}
 */
function validateSecret(rawSecret, varName, { required = false } = {}) {
  if (rawSecret === undefined || rawSecret === '') {
    if (required) {
      throw new Error(
        `Missing required environment variable ${varName}. Check apps/api/.env against apps/api/.env.example.`
      );
    }
    return undefined;
  }

  if (typeof rawSecret !== 'string' || rawSecret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `Invalid ${varName}: must be a non-empty string of at least ${MIN_SECRET_LENGTH} characters.`
    );
  }

  return rawSecret;
}

/**
 * Parses a duration string (e.g., "15m", "900s", "1h") into positive integer seconds.
 *
 * @param {string} rawDuration
 * @param {string} varName
 * @returns {number}
 */
export function parseDurationToSeconds(rawDuration, varName = 'DURATION') {
  if (typeof rawDuration !== 'string' || !rawDuration.trim()) {
    throw new Error(`Invalid ${varName}: duration must be a non-empty string.`);
  }

  const normalized = rawDuration.trim();
  const match = /^(\d+)([smhd]?)$/i.exec(normalized);
  if (!match) {
    throw new Error(
      `Invalid ${varName} "${normalized}": expected positive integer with optional unit (s, m, h, d).`
    );
  }

  const amount = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const seconds = amount * DURATION_MULTIPLIERS[unit];

  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    throw new Error(`Invalid ${varName} "${normalized}": duration must be greater than 0 seconds.`);
  }

  return seconds;
}

/**
 * Parses and validates environment variables from a plain key-value object.
 * Does not mutate process.env or log secret values.
 *
 * @param {Record<string, string|undefined>} [rawEnv]
 * @returns {Readonly<{
 *   nodeEnv: 'development' | 'test' | 'production',
 *   isProduction: boolean,
 *   isTest: boolean,
 *   port: number,
 *   mongoUri: string,
 *   corsOrigins: string[],
 *   logLevel: string,
 *   swaggerEnabled: boolean
 * }>}
 */
export function loadEnvConfig(rawEnv = process.env) {
  const nodeEnv = rawEnv.NODE_ENV ? rawEnv.NODE_ENV.trim() : 'development';
  if (!VALID_NODE_ENVS.has(nodeEnv)) {
    throw new Error(
      `Invalid NODE_ENV "${nodeEnv}": must be one of ${Array.from(VALID_NODE_ENVS).join(', ')}.`
    );
  }

  const isTest = nodeEnv === 'test';
  const isProduction = nodeEnv === 'production';

  const port = validatePort(rawEnv.PORT, nodeEnv);
  const mongoUri = isTest
    ? validateMongoUri(rawEnv.MONGODB_TEST_URI, 'MONGODB_TEST_URI', { requireTestSuffix: true })
    : validateMongoUri(rawEnv.MONGODB_URI, 'MONGODB_URI');

  const corsOrigins = validateOriginList(
    rawEnv.CORS_ORIGINS,
    'CORS_ORIGINS',
    nodeEnv,
    'http://localhost:5173,http://localhost:5174'
  );
  const authAllowedOrigins = validateOriginList(
    rawEnv.AUTH_ALLOWED_ORIGINS,
    'AUTH_ALLOWED_ORIGINS',
    nodeEnv,
    'http://localhost:5173'
  );

  const defaultLogLevel = isTest ? 'silent' : 'info';
  const logLevel = rawEnv.LOG_LEVEL ? rawEnv.LOG_LEVEL.trim() : defaultLogLevel;
  if (!VALID_LOG_LEVELS.has(logLevel)) {
    throw new Error(
      `Invalid LOG_LEVEL "${logLevel}": must be one of ${Array.from(VALID_LOG_LEVELS).join(', ')}.`
    );
  }

  const swaggerEnabled = nodeEnv === 'development';

  const jwtAccessSecret = validateSecret(rawEnv.JWT_ACCESS_SECRET, 'JWT_ACCESS_SECRET', {
    required: isProduction,
  });
  const jwtAccessExpiresIn = rawEnv.JWT_ACCESS_EXPIRES_IN
    ? rawEnv.JWT_ACCESS_EXPIRES_IN.trim()
    : '15m';
  const jwtAccessExpiresInSeconds = parseDurationToSeconds(
    jwtAccessExpiresIn,
    'JWT_ACCESS_EXPIRES_IN'
  );
  const jwtRefreshExpiresIn = rawEnv.JWT_REFRESH_EXPIRES_IN
    ? rawEnv.JWT_REFRESH_EXPIRES_IN.trim()
    : '7d';
  const jwtRefreshExpiresInSeconds = parseDurationToSeconds(
    jwtRefreshExpiresIn,
    'JWT_REFRESH_EXPIRES_IN'
  );
  const csrfSecret = validateSecret(rawEnv.CSRF_SECRET, 'CSRF_SECRET', {
    required: isProduction,
  });

  return Object.freeze({
    nodeEnv,
    isProduction,
    isTest,
    port,
    mongoUri,
    corsOrigins,
    authAllowedOrigins,
    logLevel,
    swaggerEnabled,
    jwtAccessSecret,
    jwtAccessExpiresIn,
    jwtAccessExpiresInSeconds,
    jwtRefreshExpiresIn,
    jwtRefreshExpiresInSeconds,
    csrfSecret,
  });
}

/**
 * Loads apps/api/.env (without overriding existing process.env values) and validates config.
 *
 * @param {string} [envFilePath]
 */
export function initEnv(envFilePath = DEFAULT_ENV_PATH) {
  dotenv.config({ path: envFilePath, quiet: true });
  return loadEnvConfig(process.env);
}

