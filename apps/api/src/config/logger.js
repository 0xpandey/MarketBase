import pino from 'pino';
import pinoHttp from 'pino-http';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["x-goog-api-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
  '*.csrfSecret',
  '*.jwtAccessSecret',
  '*.geminiApiKey',
  '*.apiKey',
  '*.token',
];

/**
 * Creates the base Pino logger with automatic secret/credential redaction.
 *
 * @param {{ level?: string, nodeEnv?: string }} [options]
 * @returns {import('pino').Logger}
 */
export function createLogger({ level = 'info', nodeEnv = 'development' } = {}) {
  return pino({
    level,
    base: {
      service: 'marketpulse-api',
      env: nodeEnv,
    },
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

/**
 * Creates HTTP request logging middleware bound to the application logger.
 *
 * @param {import('pino').Logger} logger
 */
export function createHttpLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.id,
    customProps: (req) => ({
      requestId: req.id,
    }),
    customSuccessMessage: (req, res) => `${req.method} ${req.originalUrl} ${res.statusCode}`,
    customErrorMessage: (req, res, err) =>
      `${req.method} ${req.originalUrl} ${res.statusCode} - ${err.message}`,
  });
}
