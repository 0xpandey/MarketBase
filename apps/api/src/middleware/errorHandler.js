import { AppError } from '../shared/AppError.js';

/**
 * Maps known Mongoose and body-parser errors into safe AppError instances.
 *
 * @param {unknown} err
 * @returns {AppError}
 */
function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err && typeof err === 'object') {
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      return new AppError(400, 'INVALID_JSON', 'Malformed JSON request body.');
    }

    if (err.type === 'entity.too.large' || err.status === 413) {
      return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds the allowed size limit.');
    }

    if (err.name === 'ValidationError' && err.errors) {
      const details = Object.values(err.errors).map((item) => ({
        field: item.path,
        message: item.message,
      }));
      return new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', details);
    }

    if (err.name === 'CastError') {
      return new AppError(400, 'INVALID_ID', `Invalid value for ${err.path || 'identifier'}.`);
    }

    if (err.code === 11000) {
      const fields = err.keyPattern ? Object.keys(err.keyPattern) : [];
      return new AppError(
        409,
        'DUPLICATE_RESOURCE',
        fields.length > 0
          ? `A resource with the same ${fields.join(', ')} already exists.`
          : 'Resource already exists.'
      );
    }
  }

  return new AppError(500, 'INTERNAL_ERROR', 'An unexpected internal error occurred.');
}

/**
 * Express 404 handler for unmatched routes.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found.`));
}

/**
 * Creates centralized Express error-handling middleware.
 *
 * @param {{ logger?: import('pino').Logger, isProduction?: boolean }} [options]
 */
export function createErrorHandler({ logger, isProduction = false } = {}) {
  return (err, req, res, _next) => {
    const normalized = normalizeError(err);
    const requestId = req.id || 'req_unknown';

    if (logger) {
      const logPayload = {
        requestId,
        code: normalized.code,
        statusCode: normalized.statusCode,
        method: req.method,
        url: req.originalUrl,
      };

      if (normalized.statusCode >= 500) {
        logger.error({ ...logPayload, err }, normalized.message);
      } else {
        logger.warn(logPayload, normalized.message);
      }
    }

    const errorBody = {
      code: normalized.code,
      message:
        isProduction && normalized.statusCode >= 500
          ? 'An unexpected internal error occurred.'
          : normalized.message,
      requestId,
    };

    if (normalized.details !== undefined) {
      errorBody.details = normalized.details;
    }

    return res.status(normalized.statusCode).json({
      success: false,
      error: errorBody,
    });
  };
}
