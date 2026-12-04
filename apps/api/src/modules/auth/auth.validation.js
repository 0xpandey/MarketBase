import { AppError } from '../../shared/AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_LOGIN_KEYS = new Set(['email', 'password']);

/**
 * Strictly validates POST /api/v1/auth/login request bodies.
 * Rejects unexpected fields (400 VALIDATION_ERROR) and normalizes email.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export function validateLoginBody(req, _res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(
      new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.')
    );
  }

  const unexpectedKeys = Object.keys(body).filter((key) => !ALLOWED_LOGIN_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return next(
      new AppError(
        400,
        'VALIDATION_ERROR',
        'Unexpected fields in request body.',
        unexpectedKeys.map((field) => ({
          field,
          message: `Field "${field}" is not allowed.`,
        }))
      )
    );
  }

  const errors = [];
  const rawEmail = body.email;
  const rawPassword = body.password;

  let normalizedEmail = '';
  if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
    errors.push({ field: 'email', message: 'Email is required.' });
  } else {
    normalizedEmail = rawEmail.trim().toLowerCase();
    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      errors.push({ field: 'email', message: 'Email must be a valid email address.' });
    }
  }

  if (typeof rawPassword !== 'string' || rawPassword.length === 0) {
    errors.push({ field: 'password', message: 'Password is required.' });
  }

  if (errors.length > 0) {
    return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
  }

  req.validatedBody = {
    email: normalizedEmail,
    password: rawPassword,
  };

  return next();
}
