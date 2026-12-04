import { AppError } from '../../shared/AppError.js';

const ALLOWED_LIST_QUERY_KEYS = new Set(['unreadOnly', 'page', 'limit']);

function rejectUnexpectedKeys(obj, allowedKeys, location = 'query parameters') {
  const unexpected = Object.keys(obj).filter((key) => !allowedKeys.has(key));
  if (unexpected.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Unexpected fields in ${location}.`,
      unexpected.map((field) => ({
        field,
        message: `Field "${field}" is not allowed.`,
      }))
    );
  }
}

/**
 * Validates GET /api/v1/notifications query parameters.
 */
export function validateListNotificationsQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_QUERY_KEYS);

    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      unreadOnly: false,
    };

    if (query.unreadOnly !== undefined) {
      if (query.unreadOnly === 'true' || query.unreadOnly === true) {
        validated.unreadOnly = true;
      } else if (query.unreadOnly === 'false' || query.unreadOnly === false) {
        validated.unreadOnly = false;
      } else {
        errors.push({ field: 'unreadOnly', message: 'unreadOnly must be true or false.' });
      }
    }

    if (query.page !== undefined) {
      const page = Number(query.page);
      if (!Number.isInteger(page) || page < 1) {
        errors.push({ field: 'page', message: 'page must be a positive integer.' });
      } else {
        validated.page = page;
      }
    }

    if (query.limit !== undefined) {
      const limit = Number(query.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 100.' });
      } else {
        validated.limit = limit;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid notification query parameters.', errors);
    }

    req.validatedQuery = validated;
    next();
  } catch (err) {
    next(err);
  }
}
