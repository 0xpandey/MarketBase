import mongoose from 'mongoose';
import { AppError } from './AppError.js';

/**
 * Validates that a value is a valid 24-char MongoDB ObjectId string or ObjectId instance.
 *
 * @param {unknown} value
 * @param {string} [fieldName]
 * @returns {string}
 */
export function assertValidObjectId(value, fieldName = 'id') {
  if (typeof value === 'string' && mongoose.isValidObjectId(value) && /^[a-f0-9]{24}$/i.test(value)) {
    return value;
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return String(value);
  }

  throw new AppError(400, 'INVALID_ID', `Invalid ${fieldName} identifier.`);
}

/**
 * Express middleware that validates a route parameter as a MongoDB ObjectId.
 *
 * @param {string} [paramName]
 */
export function validateObjectIdParam(paramName = 'id') {
  return (req, _res, next) => {
    try {
      assertValidObjectId(req.params?.[paramName], paramName);
      next();
    } catch (err) {
      next(err);
    }
  };
}
