import { AppError } from '../../shared/AppError.js';
import { validatePassword } from './password.utils.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_LOGIN_KEYS = new Set(['email', 'password']);
const ALLOWED_CHANGE_PASSWORD_KEYS = new Set([
  'currentPassword',
  'newPassword',
  'confirmPassword',
]);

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

/**
 * Strictly validates PATCH /api/v1/auth/password request bodies.
 * Rejects unexpected fields (400 VALIDATION_ERROR), enforces password policy,
 * and requires matching confirmPassword.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export function validateChangePasswordBody(req, _res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(
      new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.')
    );
  }

  const unexpectedKeys = Object.keys(body).filter(
    (key) => !ALLOWED_CHANGE_PASSWORD_KEYS.has(key)
  );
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
  const rawCurrentPassword = body.currentPassword;
  const rawNewPassword = body.newPassword;
  const rawConfirmPassword = body.confirmPassword;

  if (typeof rawCurrentPassword !== 'string' || rawCurrentPassword.length === 0) {
    errors.push({ field: 'currentPassword', message: 'Current password is required.' });
  }

  if (typeof rawNewPassword !== 'string' || rawNewPassword.length === 0) {
    errors.push({ field: 'newPassword', message: 'New password is required.' });
  } else {
    try {
      validatePassword(rawNewPassword);
    } catch (err) {
      errors.push({ field: 'newPassword', message: err.message });
    }
  }

  if (typeof rawConfirmPassword !== 'string' || rawConfirmPassword.length === 0) {
    errors.push({ field: 'confirmPassword', message: 'Password confirmation is required.' });
  } else if (typeof rawNewPassword === 'string' && rawConfirmPassword !== rawNewPassword) {
    errors.push({
      field: 'confirmPassword',
      message: 'Password confirmation does not match new password.',
    });
  }

  if (errors.length > 0) {
    return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
  }

  req.validatedBody = {
    currentPassword: rawCurrentPassword,
    newPassword: rawNewPassword,
  };

  return next();
}
