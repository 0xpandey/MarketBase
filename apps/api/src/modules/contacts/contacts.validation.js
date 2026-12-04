import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { isValidEmail } from './contact.model.js';

const ALLOWED_CREATE_KEYS = new Set([
  'company',
  'firstName',
  'lastName',
  'email',
  'phone',
  'jobTitle',
  'department',
  'isPrimary',
  'owner',
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'firstName',
  'lastName',
  'email',
  'phone',
  'jobTitle',
  'department',
  'isPrimary',
  'owner',
]);

const ALLOWED_LIST_QUERY_KEYS = new Set([
  'search',
  'company',
  'companyId',
  'includeArchived',
  'sort',
  'page',
  'limit',
]);

export const ALLOWED_CONTACT_SORT_FIELDS = Object.freeze({
  firstName: { firstName: 1, lastName: 1, _id: 1 },
  '-firstName': { firstName: -1, lastName: -1, _id: -1 },
  lastName: { lastName: 1, firstName: 1, _id: 1 },
  '-lastName': { lastName: -1, firstName: -1, _id: -1 },
  isPrimary: { isPrimary: 1, firstName: 1, _id: 1 },
  '-isPrimary': { isPrimary: -1, firstName: 1, _id: -1 },
  createdAt: { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
  updatedAt: { updatedAt: 1, _id: 1 },
  '-updatedAt': { updatedAt: -1, _id: -1 },
});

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

function validateRequiredString(value, fieldName, maxLength, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push({ field: fieldName, message: `${fieldName} is required.` });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    errors.push({
      field: fieldName,
      message: `${fieldName} must be at most ${maxLength} characters.`,
    });
    return undefined;
  }
  return trimmed;
}

function validateOptionalString(value, fieldName, maxLength, errors) {
  if (value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    errors.push({ field: fieldName, message: `${fieldName} must be a string.` });
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length > maxLength) {
    errors.push({
      field: fieldName,
      message: `${fieldName} must be at most ${maxLength} characters.`,
    });
    return undefined;
  }
  return trimmed;
}

/**
 * Validates POST /api/v1/contacts request body.
 */
export function validateCreateContactBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    if (typeof body.company !== 'string' || !body.company.trim()) {
      errors.push({ field: 'company', message: 'company is required.' });
    } else {
      try {
        validated.company = assertValidObjectId(body.company.trim(), 'company');
      } catch {
        errors.push({ field: 'company', message: 'company must be a valid ObjectId.' });
      }
    }

    const firstName = validateRequiredString(body.firstName, 'firstName', 100, errors);
    if (firstName) validated.firstName = firstName;

    const lastName = validateRequiredString(body.lastName, 'lastName', 100, errors);
    if (lastName) validated.lastName = lastName;

    if (typeof body.email !== 'string' || !isValidEmail(body.email)) {
      errors.push({ field: 'email', message: 'email must be a valid email address.' });
    } else {
      validated.email = body.email.trim().toLowerCase();
    }

    if (body.phone !== undefined) {
      const phone = validateOptionalString(body.phone, 'phone', 40, errors);
      if (phone !== undefined) validated.phone = phone;
    }

    if (body.jobTitle !== undefined) {
      const jobTitle = validateOptionalString(body.jobTitle, 'jobTitle', 120, errors);
      if (jobTitle !== undefined) validated.jobTitle = jobTitle;
    }

    if (body.department !== undefined) {
      const department = validateOptionalString(body.department, 'department', 100, errors);
      if (department !== undefined) validated.department = department;
    }

    if (body.isPrimary !== undefined) {
      if (typeof body.isPrimary !== 'boolean') {
        errors.push({ field: 'isPrimary', message: 'isPrimary must be a boolean.' });
      } else {
        validated.isPrimary = body.isPrimary;
      }
    }

    if (body.owner !== undefined) {
      if (typeof body.owner !== 'string' || !body.owner.trim()) {
        errors.push({ field: 'owner', message: 'owner must be a valid ObjectId.' });
      } else {
        try {
          validated.owner = assertValidObjectId(body.owner.trim(), 'owner');
        } catch {
          errors.push({ field: 'owner', message: 'owner must be a valid ObjectId.' });
        }
      }
    }

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
    }

    req.validatedBody = validated;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Validates PATCH /api/v1/contacts/:id request body.
 */
export function validateUpdateContactBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_UPDATE_KEYS);

    const body = req.body;
    if (Object.keys(body).length === 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'At least one updatable field must be provided.'
      );
    }

    const errors = [];
    const validated = {};

    if (body.firstName !== undefined) {
      const firstName = validateRequiredString(body.firstName, 'firstName', 100, errors);
      if (firstName) validated.firstName = firstName;
    }

    if (body.lastName !== undefined) {
      const lastName = validateRequiredString(body.lastName, 'lastName', 100, errors);
      if (lastName) validated.lastName = lastName;
    }

    if (body.email !== undefined) {
      if (typeof body.email !== 'string' || !isValidEmail(body.email)) {
        errors.push({ field: 'email', message: 'email must be a valid email address.' });
      } else {
        validated.email = body.email.trim().toLowerCase();
      }
    }

    if (body.phone !== undefined) {
      if (body.phone === null || body.phone === '') {
        validated.phone = undefined;
      } else {
        const phone = validateOptionalString(body.phone, 'phone', 40, errors);
        if (phone !== undefined) validated.phone = phone;
      }
    }

    if (body.jobTitle !== undefined) {
      if (body.jobTitle === null || body.jobTitle === '') {
        validated.jobTitle = undefined;
      } else {
        const jobTitle = validateOptionalString(body.jobTitle, 'jobTitle', 120, errors);
        if (jobTitle !== undefined) validated.jobTitle = jobTitle;
      }
    }

    if (body.department !== undefined) {
      if (body.department === null || body.department === '') {
        validated.department = undefined;
      } else {
        const department = validateOptionalString(body.department, 'department', 100, errors);
        if (department !== undefined) validated.department = department;
      }
    }

    if (body.isPrimary !== undefined) {
      if (typeof body.isPrimary !== 'boolean') {
        errors.push({ field: 'isPrimary', message: 'isPrimary must be a boolean.' });
      } else {
        validated.isPrimary = body.isPrimary;
      }
    }

    if (body.owner !== undefined) {
      if (typeof body.owner !== 'string' || !body.owner.trim()) {
        errors.push({ field: 'owner', message: 'owner must be a valid ObjectId.' });
      } else {
        try {
          validated.owner = assertValidObjectId(body.owner.trim(), 'owner');
        } catch {
          errors.push({ field: 'owner', message: 'owner must be a valid ObjectId.' });
        }
      }
    }

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
    }

    req.validatedBody = validated;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Validates GET /api/v1/contacts query parameters.
 */
export function validateListContactsQuery(req, _res, next) {
  try {
    ensurePlainObject(req.query, 'Query parameters must be an object.');
    rejectUnexpectedKeys(req.query, ALLOWED_LIST_QUERY_KEYS, 'query parameters');

    const query = req.query;
    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: '-isPrimary',
      includeArchived: false,
    };

    for (const [key, val] of Object.entries(query)) {
      if (Array.isArray(val) || (typeof val === 'object' && val !== null)) {
        errors.push({ field: key, message: `${key} must be a single scalar value.` });
      }
    }

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', errors));
    }

    if (query.search !== undefined && query.search !== '') {
      const s = String(query.search).trim();
      if (s.length > 100) {
        errors.push({ field: 'search', message: 'search must be at most 100 characters.' });
      } else if (s) {
        validated.search = s;
      }
    }

    const companyParam = query.company !== undefined ? query.company : query.companyId;
    if (companyParam !== undefined && companyParam !== '') {
      try {
        validated.company = assertValidObjectId(String(companyParam).trim(), 'company');
      } catch {
        errors.push({ field: 'company', message: 'company must be a valid ObjectId.' });
      }
    }

    if (query.includeArchived !== undefined && query.includeArchived !== '') {
      if (query.includeArchived === 'true' || query.includeArchived === true) {
        validated.includeArchived = true;
      } else if (query.includeArchived === 'false' || query.includeArchived === false) {
        validated.includeArchived = false;
      } else {
        errors.push({ field: 'includeArchived', message: 'includeArchived must be true or false.' });
      }
    }

    if (query.sort !== undefined && query.sort !== '') {
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_CONTACT_SORT_FIELDS, query.sort)) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_CONTACT_SORT_FIELDS).join(', ')}.`,
        });
      } else {
        validated.sort = query.sort;
      }
    }

    if (query.page !== undefined && query.page !== '') {
      const parsedPage = Number(query.page);
      if (!Number.isInteger(parsedPage) || parsedPage < 1) {
        errors.push({ field: 'page', message: 'page must be a positive integer.' });
      } else {
        validated.page = parsedPage;
      }
    }

    if (query.limit !== undefined && query.limit !== '') {
      const parsedLimit = Number(query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
        errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 100.' });
      } else {
        validated.limit = parsedLimit;
      }
    }

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', errors));
    }

    req.validatedQuery = validated;
    return next();
  } catch (err) {
    return next(err);
  }
}
