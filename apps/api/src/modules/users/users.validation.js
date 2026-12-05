import { AppError } from '../../shared/AppError.js';
import { VALID_USER_ROLES } from './user.model.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLE_SET = new Set(VALID_USER_ROLES);

const ALLOWED_LIST_USERS_QUERY_KEYS = new Set([
  'search',
  'role',
  'isActive',
  'sort',
  'page',
  'limit',
]);

const ALLOWED_CREATE_USER_KEYS = new Set(['name', 'email', 'password', 'role']);
const ALLOWED_UPDATE_USER_KEYS = new Set(['role', 'isActive']);

export const ALLOWED_USER_SORT_FIELDS = Object.freeze({
  createdAt: { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
  name: { name: 1, _id: 1 },
  '-name': { name: -1, _id: -1 },
  email: { email: 1, _id: 1 },
  '-email': { email: -1, _id: -1 },
  role: { role: 1, _id: 1 },
  '-role': { role: -1, _id: -1 },
  lastLoginAt: { lastLoginAt: 1, _id: 1 },
  '-lastLoginAt': { lastLoginAt: -1, _id: -1 },
});

export const SALES_REP_DIRECTORY_SORT_FIELDS = new Set([
  'name',
  '-name',
  'createdAt',
  '-createdAt',
]);

function ensurePlainObject(value, message = 'Request body must be a JSON object.') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', message);
  }
}

function rejectUnexpectedKeys(obj, allowedKeys, location = 'request body') {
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
 * Validates query parameters for GET /api/v1/users.
 */
export function validateListUsersQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_USERS_QUERY_KEYS, 'query parameters');

    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: '-createdAt',
    };

    if (query.search !== undefined) {
      if (typeof query.search !== 'string') {
        errors.push({ field: 'search', message: 'search must be a string.' });
      } else {
        const trimmed = query.search.trim();
        if (trimmed.length > 100) {
          errors.push({ field: 'search', message: 'search must be at most 100 characters.' });
        } else if (trimmed.length > 0) {
          validated.search = trimmed;
        }
      }
    }

    if (query.role !== undefined && query.role !== '') {
      if (typeof query.role !== 'string' || !VALID_ROLE_SET.has(query.role)) {
        errors.push({
          field: 'role',
          message: `role must be one of: ${VALID_USER_ROLES.join(', ')}.`,
        });
      } else {
        validated.role = query.role;
      }
    }

    if (query.isActive !== undefined && query.isActive !== '') {
      if (query.isActive === 'true' || query.isActive === true) {
        validated.isActive = true;
      } else if (query.isActive === 'false' || query.isActive === false) {
        validated.isActive = false;
      } else {
        errors.push({ field: 'isActive', message: 'isActive must be true or false.' });
      }
    }

    if (query.sort !== undefined && query.sort !== '') {
      if (typeof query.sort !== 'string' || !ALLOWED_USER_SORT_FIELDS[query.sort]) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_USER_SORT_FIELDS).join(', ')}.`,
        });
      } else {
        validated.sort = query.sort;
      }
    }

    if (query.page !== undefined) {
      const pageNum = Number(query.page);
      if (!Number.isInteger(pageNum) || pageNum < 1) {
        errors.push({ field: 'page', message: 'page must be a positive integer.' });
      } else {
        validated.page = pageNum;
      }
    }

    if (query.limit !== undefined) {
      const limitNum = Number(query.limit);
      if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
        errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 100.' });
      } else {
        validated.limit = limitNum;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', errors);
    }

    req.validatedQuery = validated;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Validates request body for POST /api/v1/users.
 */
export function validateCreateUserBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_USER_KEYS);

    const errors = [];
    const { name, email, password, role } = req.body;

    let cleanName;
    if (typeof name !== 'string' || !name.trim()) {
      errors.push({ field: 'name', message: 'name is required.' });
    } else {
      cleanName = name.trim();
      if (cleanName.length > 100) {
        errors.push({ field: 'name', message: 'name must be at most 100 characters.' });
      }
    }

    let cleanEmail;
    if (typeof email !== 'string' || !email.trim()) {
      errors.push({ field: 'email', message: 'email is required.' });
    } else {
      cleanEmail = email.trim().toLowerCase();
      if (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
        errors.push({ field: 'email', message: 'email must be a valid email address.' });
      }
    }

    if (typeof password !== 'string' || password.length === 0) {
      errors.push({ field: 'password', message: 'password is required.' });
    } else if (password.trim().length === 0) {
      errors.push({ field: 'password', message: 'password must not be whitespace only.' });
    } else if (password.length < 12) {
      errors.push({
        field: 'password',
        message: 'password must be at least 12 characters long.',
      });
    } else if (Buffer.byteLength(password, 'utf8') > 72) {
      errors.push({
        field: 'password',
        message: 'password must not exceed 72 UTF-8 bytes.',
      });
    }

    if (typeof role !== 'string' || !VALID_ROLE_SET.has(role)) {
      errors.push({
        field: 'role',
        message: `role must be one of: ${VALID_USER_ROLES.join(', ')}.`,
      });
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
    }

    req.validatedBody = {
      name: cleanName,
      email: cleanEmail,
      password,
      role,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Validates request body for PATCH /api/v1/users/:id.
 */
export function validateUpdateUserBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_UPDATE_USER_KEYS);

    const keys = Object.keys(req.body);
    if (keys.length === 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'At least one updatable field (role or isActive) is required.'
      );
    }

    const errors = [];
    const validated = {};

    if (req.body.role !== undefined) {
      if (typeof req.body.role !== 'string' || !VALID_ROLE_SET.has(req.body.role)) {
        errors.push({
          field: 'role',
          message: `role must be one of: ${VALID_USER_ROLES.join(', ')}.`,
        });
      } else {
        validated.role = req.body.role;
      }
    }

    if (req.body.isActive !== undefined) {
      if (typeof req.body.isActive !== 'boolean') {
        errors.push({ field: 'isActive', message: 'isActive must be a boolean.' });
      } else {
        validated.isActive = req.body.isActive;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
    }

    req.validatedBody = validated;
    next();
  } catch (err) {
    next(err);
  }
}
