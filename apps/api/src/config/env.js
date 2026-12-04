import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, '../../.env');

const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);
const VALID_LOG_LEVELS = new Set(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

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
function validateCorsOrigins(rawOrigins, nodeEnv) {
  let source = rawOrigins;
  if (!source || !source.trim()) {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable CORS_ORIGINS in production mode.');
    }
    source = 'http://localhost:5173,http://localhost:5174';
  }

  const origins = source
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('Invalid CORS_ORIGINS: must contain at least one valid origin URL.');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('Invalid CORS_ORIGINS: wildcard "*" is prohibited when credentials are enabled.');
    }

    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS_ORIGINS entry "${origin}": must be a valid http:// or https:// URL.`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid CORS_ORIGINS entry "${origin}": protocol must be http: or https:.`);
    }

    if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error(
        `Invalid CORS_ORIGINS entry "${origin}": origin must not include a path, query string, or hash.`
      );
    }
  }

  return origins;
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

  const corsOrigins = validateCorsOrigins(rawEnv.CORS_ORIGINS, nodeEnv);

  const defaultLogLevel = isTest ? 'silent' : 'info';
  const logLevel = rawEnv.LOG_LEVEL ? rawEnv.LOG_LEVEL.trim() : defaultLogLevel;
  if (!VALID_LOG_LEVELS.has(logLevel)) {
    throw new Error(
      `Invalid LOG_LEVEL "${logLevel}": must be one of ${Array.from(VALID_LOG_LEVELS).join(', ')}.`
    );
  }

  const swaggerEnabled = nodeEnv === 'development';

  return Object.freeze({
    nodeEnv,
    isProduction,
    isTest,
    port,
    mongoUri,
    corsOrigins,
    logLevel,
    swaggerEnabled,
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

