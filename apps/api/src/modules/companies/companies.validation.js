import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import {
  VALID_COMPANY_SIZES,
  VALID_COMPANY_STATUSES,
  isValidDomain,
  isValidHttpUrl,
} from './company.model.js';

const ALLOWED_CREATE_KEYS = new Set([
  'name',
  'industry',
  'country',
  'companySize',
  'status',
  'owner',
  'website',
  'domain',
  'location',
  'city',
  'employeeCount',
  'annualRevenue',
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'name',
  'industry',
  'country',
  'companySize',
  'status',
  'owner',
  'website',
  'domain',
  'location',
  'city',
  'employeeCount',
  'annualRevenue',
]);

const ALLOWED_LIST_QUERY_KEYS = new Set([
  'search',
  'industry',
  'country',
  'status',
  'companySize',
  'size',
  'minIntent',
  'includeArchived',
  'sort',
  'page',
  'limit',
]);

export const ALLOWED_COMPANY_SORT_FIELDS = Object.freeze({
  intentScore: { intentScore: 1, _id: 1 },
  '-intentScore': { intentScore: -1, _id: -1 },
  lastActivityAt: { lastActivityAt: 1, _id: 1 },
  '-lastActivityAt': { lastActivityAt: -1, _id: -1 },
  name: { name: 1, _id: 1 },
  '-name': { name: -1, _id: -1 },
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

function validateOptionalString(value, fieldName, maxLength, errors, { allowNull = false } = {}) {
  if (value === null || value === '') {
    return allowNull ? undefined : undefined;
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
 * Validates POST /api/v1/companies request body.
 */
export function validateCreateCompanyBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    const name = validateRequiredString(body.name, 'name', 150, errors);
    if (name) validated.name = name;

    const industry = validateRequiredString(body.industry, 'industry', 100, errors);
    if (industry) validated.industry = industry;

    const country = validateRequiredString(body.country, 'country', 100, errors);
    if (country) validated.country = country;

    if (typeof body.companySize !== 'string' || !VALID_COMPANY_SIZES.includes(body.companySize)) {
      errors.push({
        field: 'companySize',
        message: `companySize must be one of: ${VALID_COMPANY_SIZES.join(', ')}.`,
      });
    } else {
      validated.companySize = body.companySize;
    }

    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_COMPANY_STATUSES.includes(body.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_COMPANY_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = body.status;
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

    if (body.website !== undefined && body.website !== null && body.website !== '') {
      if (typeof body.website !== 'string' || !isValidHttpUrl(body.website)) {
        errors.push({
          field: 'website',
          message: 'website must be a valid http:// or https:// URL.',
        });
      } else if (body.website.trim().length > 300) {
        errors.push({ field: 'website', message: 'website must be at most 300 characters.' });
      } else {
        validated.website = body.website.trim();
      }
    }

    if (body.domain !== undefined && body.domain !== null && body.domain !== '') {
      if (typeof body.domain !== 'string' || !isValidDomain(body.domain)) {
        errors.push({
          field: 'domain',
          message: 'domain must be a valid hostname (e.g., example.com).',
        });
      } else {
        validated.domain = body.domain.trim().toLowerCase();
      }
    }

    if (body.location !== undefined) {
      const loc = validateOptionalString(body.location, 'location', 150, errors);
      if (loc !== undefined) validated.location = loc;
    }

    if (body.city !== undefined) {
      const city = validateOptionalString(body.city, 'city', 100, errors);
      if (city !== undefined) validated.city = city;
    }

    if (body.employeeCount !== undefined && body.employeeCount !== null && body.employeeCount !== '') {
      if (
        typeof body.employeeCount !== 'number' ||
        !Number.isFinite(body.employeeCount) ||
        !Number.isInteger(body.employeeCount) ||
        body.employeeCount < 1
      ) {
        errors.push({
          field: 'employeeCount',
          message: 'employeeCount must be an integer >= 1.',
        });
      } else {
        validated.employeeCount = body.employeeCount;
      }
    }

    if (body.annualRevenue !== undefined && body.annualRevenue !== null && body.annualRevenue !== '') {
      if (
        typeof body.annualRevenue !== 'number' ||
        !Number.isFinite(body.annualRevenue) ||
        body.annualRevenue < 0
      ) {
        errors.push({
          field: 'annualRevenue',
          message: 'annualRevenue must be a finite number >= 0.',
        });
      } else {
        validated.annualRevenue = body.annualRevenue;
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
 * Validates PATCH /api/v1/companies/:id request body.
 */
export function validateUpdateCompanyBody(req, _res, next) {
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

    if (body.name !== undefined) {
      const name = validateRequiredString(body.name, 'name', 150, errors);
      if (name) validated.name = name;
    }

    if (body.industry !== undefined) {
      const industry = validateRequiredString(body.industry, 'industry', 100, errors);
      if (industry) validated.industry = industry;
    }

    if (body.country !== undefined) {
      const country = validateRequiredString(body.country, 'country', 100, errors);
      if (country) validated.country = country;
    }

    if (body.companySize !== undefined) {
      if (typeof body.companySize !== 'string' || !VALID_COMPANY_SIZES.includes(body.companySize)) {
        errors.push({
          field: 'companySize',
          message: `companySize must be one of: ${VALID_COMPANY_SIZES.join(', ')}.`,
        });
      } else {
        validated.companySize = body.companySize;
      }
    }

    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_COMPANY_STATUSES.includes(body.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_COMPANY_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = body.status;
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

    if (body.website !== undefined) {
      if (body.website === null || body.website === '') {
        validated.website = undefined;
      } else if (typeof body.website !== 'string' || !isValidHttpUrl(body.website)) {
        errors.push({
          field: 'website',
          message: 'website must be a valid http:// or https:// URL.',
        });
      } else if (body.website.trim().length > 300) {
        errors.push({ field: 'website', message: 'website must be at most 300 characters.' });
      } else {
        validated.website = body.website.trim();
      }
    }

    if (body.domain !== undefined) {
      if (body.domain === null || body.domain === '') {
        validated.domain = undefined;
      } else if (typeof body.domain !== 'string' || !isValidDomain(body.domain)) {
        errors.push({
          field: 'domain',
          message: 'domain must be a valid hostname (e.g., example.com).',
        });
      } else {
        validated.domain = body.domain.trim().toLowerCase();
      }
    }

    if (body.location !== undefined) {
      if (body.location === null || body.location === '') {
        validated.location = undefined;
      } else {
        const loc = validateOptionalString(body.location, 'location', 150, errors);
        if (loc !== undefined) validated.location = loc;
      }
    }

    if (body.city !== undefined) {
      if (body.city === null || body.city === '') {
        validated.city = undefined;
      } else {
        const city = validateOptionalString(body.city, 'city', 100, errors);
        if (city !== undefined) validated.city = city;
      }
    }

    if (body.employeeCount !== undefined) {
      if (body.employeeCount === null || body.employeeCount === '') {
        validated.employeeCount = undefined;
      } else if (
        typeof body.employeeCount !== 'number' ||
        !Number.isFinite(body.employeeCount) ||
        !Number.isInteger(body.employeeCount) ||
        body.employeeCount < 1
      ) {
        errors.push({
          field: 'employeeCount',
          message: 'employeeCount must be an integer >= 1.',
        });
      } else {
        validated.employeeCount = body.employeeCount;
      }
    }

    if (body.annualRevenue !== undefined) {
      if (body.annualRevenue === null || body.annualRevenue === '') {
        validated.annualRevenue = undefined;
      } else if (
        typeof body.annualRevenue !== 'number' ||
        !Number.isFinite(body.annualRevenue) ||
        body.annualRevenue < 0
      ) {
        errors.push({
          field: 'annualRevenue',
          message: 'annualRevenue must be a finite number >= 0.',
        });
      } else {
        validated.annualRevenue = body.annualRevenue;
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
 * Validates GET /api/v1/companies query parameters.
 */
export function validateListCompaniesQuery(req, _res, next) {
  try {
    ensurePlainObject(req.query, 'Query parameters must be an object.');
    rejectUnexpectedKeys(req.query, ALLOWED_LIST_QUERY_KEYS, 'query parameters');

    const query = req.query;
    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: '-intentScore',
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

    if (query.industry !== undefined && query.industry !== '') {
      const ind = String(query.industry).trim();
      if (ind.length > 100) {
        errors.push({ field: 'industry', message: 'industry must be at most 100 characters.' });
      } else if (ind) {
        validated.industry = ind;
      }
    }

    if (query.country !== undefined && query.country !== '') {
      const c = String(query.country).trim();
      if (c.length > 100) {
        errors.push({ field: 'country', message: 'country must be at most 100 characters.' });
      } else if (c) {
        validated.country = c;
      }
    }

    if (query.status !== undefined && query.status !== '') {
      if (!VALID_COMPANY_STATUSES.includes(query.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_COMPANY_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = query.status;
      }
    }

    const sizeParam = query.companySize !== undefined ? query.companySize : query.size;
    if (sizeParam !== undefined && sizeParam !== '') {
      if (!VALID_COMPANY_SIZES.includes(sizeParam)) {
        errors.push({
          field: 'companySize',
          message: `companySize must be one of: ${VALID_COMPANY_SIZES.join(', ')}.`,
        });
      } else {
        validated.companySize = sizeParam;
      }
    }

    if (query.minIntent !== undefined && query.minIntent !== '') {
      const parsed = Number(query.minIntent);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        errors.push({
          field: 'minIntent',
          message: 'minIntent must be a number between 0 and 100.',
        });
      } else {
        validated.minIntent = parsed;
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
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_COMPANY_SORT_FIELDS, query.sort)) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_COMPANY_SORT_FIELDS).join(', ')}.`,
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
