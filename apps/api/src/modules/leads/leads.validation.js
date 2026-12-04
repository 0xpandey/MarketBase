import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { VALID_LEAD_SOURCES, VALID_LEAD_STATUSES } from './lead.model.js';

const ALLOWED_CREATE_KEYS = new Set([
  'title',
  'company',
  'contact',
  'assignedTo',
  'source',
  'campaign',
  'estimatedValue',
  'notes',
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'title',
  'company',
  'contact',
  'assignedTo',
  'source',
  'campaign',
  'estimatedValue',
  'notes',
]);

const ALLOWED_STATUS_KEYS = new Set(['status', 'lostReason']);

const ALLOWED_LIST_QUERY_KEYS = new Set([
  'status',
  'assignedTo',
  'company',
  'campaign',
  'source',
  'unverifiedOnly',
  'includeArchived',
  'search',
  'sort',
  'page',
  'limit',
]);

export const ALLOWED_LEAD_SORT_FIELDS = Object.freeze({
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  updatedAt: { updatedAt: 1 },
  '-updatedAt': { updatedAt: -1 },
  estimatedValue: { estimatedValue: 1, _id: 1 },
  '-estimatedValue': { estimatedValue: -1, _id: -1 },
  title: { title: 1, _id: 1 },
  '-title': { title: -1, _id: -1 },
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

function validateOptionalObjectIdField(value, fieldName, errors) {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !value.trim()) {
    errors.push({ field: fieldName, message: `${fieldName} must be a valid ObjectId or null.` });
    return undefined;
  }
  try {
    return assertValidObjectId(value.trim(), fieldName);
  } catch {
    errors.push({ field: fieldName, message: `${fieldName} must be a valid ObjectId.` });
    return undefined;
  }
}

/**
 * Validates POST /api/v1/leads request body.
 */
export function validateCreateLeadBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    if (typeof body.title !== 'string' || !body.title.trim()) {
      errors.push({ field: 'title', message: 'Lead title is required.' });
    } else if (body.title.trim().length > 160) {
      errors.push({ field: 'title', message: 'Lead title must be at most 160 characters.' });
    } else {
      validated.title = body.title.trim();
    }

    if (body.company === undefined || body.company === null) {
      errors.push({ field: 'company', message: 'Company is required for CRM-created leads.' });
    } else {
      const companyId = validateOptionalObjectIdField(body.company, 'company', errors);
      if (companyId) {
        validated.company = companyId;
      }
    }

    if (body.contact !== undefined) {
      validated.contact = validateOptionalObjectIdField(body.contact, 'contact', errors);
    }

    if (body.assignedTo !== undefined) {
      if (body.assignedTo === null) {
        errors.push({ field: 'assignedTo', message: 'assignedTo cannot be null.' });
      } else {
        validated.assignedTo = validateOptionalObjectIdField(body.assignedTo, 'assignedTo', errors);
      }
    }

    if (body.source !== undefined) {
      if (typeof body.source !== 'string' || !VALID_LEAD_SOURCES.includes(body.source)) {
        errors.push({
          field: 'source',
          message: `source must be one of: ${VALID_LEAD_SOURCES.join(', ')}.`,
        });
      } else {
        validated.source = body.source;
      }
    }

    if (body.campaign !== undefined) {
      validated.campaign = validateOptionalObjectIdField(body.campaign, 'campaign', errors);
    }

    if (body.estimatedValue !== undefined) {
      if (
        typeof body.estimatedValue !== 'number' ||
        !Number.isFinite(body.estimatedValue) ||
        body.estimatedValue < 0
      ) {
        errors.push({
          field: 'estimatedValue',
          message: 'estimatedValue must be a finite number >= 0.',
        });
      } else {
        validated.estimatedValue = body.estimatedValue;
      }
    }

    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string') {
        errors.push({ field: 'notes', message: 'notes must be a string.' });
      } else if (body.notes.trim().length > 2000) {
        errors.push({ field: 'notes', message: 'notes must be at most 2000 characters.' });
      } else {
        validated.notes = body.notes.trim();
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
 * Validates PATCH /api/v1/leads/:id request body.
 */
export function validateUpdateLeadBody(req, _res, next) {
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

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        errors.push({ field: 'title', message: 'Lead title must be a non-empty string.' });
      } else if (body.title.trim().length > 160) {
        errors.push({ field: 'title', message: 'Lead title must be at most 160 characters.' });
      } else {
        validated.title = body.title.trim();
      }
    }

    if (body.company !== undefined) {
      if (body.company === null) {
        errors.push({ field: 'company', message: 'company cannot be cleared to null.' });
      } else {
        validated.company = validateOptionalObjectIdField(body.company, 'company', errors);
      }
    }

    if (body.contact !== undefined) {
      validated.contact = validateOptionalObjectIdField(body.contact, 'contact', errors);
    }

    if (body.assignedTo !== undefined) {
      if (body.assignedTo === null) {
        errors.push({ field: 'assignedTo', message: 'assignedTo cannot be null.' });
      } else {
        validated.assignedTo = validateOptionalObjectIdField(body.assignedTo, 'assignedTo', errors);
      }
    }

    if (body.source !== undefined) {
      if (typeof body.source !== 'string' || !VALID_LEAD_SOURCES.includes(body.source)) {
        errors.push({
          field: 'source',
          message: `source must be one of: ${VALID_LEAD_SOURCES.join(', ')}.`,
        });
      } else {
        validated.source = body.source;
      }
    }

    if (body.campaign !== undefined) {
      validated.campaign = validateOptionalObjectIdField(body.campaign, 'campaign', errors);
    }

    if (body.estimatedValue !== undefined) {
      if (
        typeof body.estimatedValue !== 'number' ||
        !Number.isFinite(body.estimatedValue) ||
        body.estimatedValue < 0
      ) {
        errors.push({
          field: 'estimatedValue',
          message: 'estimatedValue must be a finite number >= 0.',
        });
      } else {
        validated.estimatedValue = body.estimatedValue;
      }
    }

    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string') {
        errors.push({ field: 'notes', message: 'notes must be a string.' });
      } else if (body.notes.trim().length > 2000) {
        errors.push({ field: 'notes', message: 'notes must be at most 2000 characters.' });
      } else {
        validated.notes = body.notes.trim();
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
 * Validates PATCH /api/v1/leads/:id/status request body.
 */
export function validateLeadStatusBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_STATUS_KEYS);

    const body = req.body;
    const errors = [];

    if (typeof body.status !== 'string' || !VALID_LEAD_STATUSES.includes(body.status)) {
      errors.push({
        field: 'status',
        message: `status must be one of: ${VALID_LEAD_STATUSES.join(', ')}.`,
      });
    }

    let trimmedLostReason;
    if (body.lostReason !== undefined && body.lostReason !== null) {
      if (typeof body.lostReason !== 'string') {
        errors.push({ field: 'lostReason', message: 'lostReason must be a string.' });
      } else {
        trimmedLostReason = body.lostReason.trim();
        if (trimmedLostReason.length > 300) {
          errors.push({
            field: 'lostReason',
            message: 'lostReason must be at most 300 characters.',
          });
        }
      }
    }

    if (body.status === 'lost') {
      if (!trimmedLostReason) {
        errors.push({
          field: 'lostReason',
          message: 'lostReason is required when transitioning a lead to lost.',
        });
      }
    } else if (trimmedLostReason) {
      errors.push({
        field: 'lostReason',
        message: 'lostReason can only be provided when transitioning to lost.',
      });
    }

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
    }

    req.validatedBody = {
      status: body.status,
      ...(body.status === 'lost' ? { lostReason: trimmedLostReason } : {}),
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Validates GET /api/v1/leads query parameters.
 */
export function validateListLeadsQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_QUERY_KEYS, 'query parameters');

    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: '-updatedAt',
      includeArchived: false,
    };

    if (query.status !== undefined && query.status !== '') {
      if (typeof query.status !== 'string' || !VALID_LEAD_STATUSES.includes(query.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_LEAD_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = query.status;
      }
    }

    if (query.source !== undefined && query.source !== '') {
      if (typeof query.source !== 'string' || !VALID_LEAD_SOURCES.includes(query.source)) {
        errors.push({
          field: 'source',
          message: `source must be one of: ${VALID_LEAD_SOURCES.join(', ')}.`,
        });
      } else {
        validated.source = query.source;
      }
    }

    for (const idField of ['assignedTo', 'company', 'campaign']) {
      if (query[idField] !== undefined && query[idField] !== '') {
        if (typeof query[idField] !== 'string') {
          errors.push({ field: idField, message: `${idField} must be a valid ObjectId.` });
        } else {
          try {
            validated[idField] = assertValidObjectId(query[idField].trim(), idField);
          } catch {
            errors.push({ field: idField, message: `${idField} must be a valid ObjectId.` });
          }
        }
      }
    }

    if (query.unverifiedOnly !== undefined && query.unverifiedOnly !== '') {
      if (query.unverifiedOnly === 'true') {
        validated.unverifiedOnly = true;
      } else if (query.unverifiedOnly === 'false') {
        validated.unverifiedOnly = false;
      } else {
        errors.push({ field: 'unverifiedOnly', message: 'unverifiedOnly must be true or false.' });
      }
    }

    if (query.includeArchived !== undefined && query.includeArchived !== '') {
      if (query.includeArchived === 'true') {
        validated.includeArchived = true;
      } else if (query.includeArchived === 'false') {
        validated.includeArchived = false;
      } else {
        errors.push({
          field: 'includeArchived',
          message: 'includeArchived must be true or false.',
        });
      }
    }

    if (query.search !== undefined && query.search !== '') {
      if (typeof query.search !== 'string') {
        errors.push({ field: 'search', message: 'search must be a string.' });
      } else if (query.search.trim().length > 100) {
        errors.push({ field: 'search', message: 'search must be at most 100 characters.' });
      } else {
        validated.search = query.search.trim();
      }
    }

    if (query.sort !== undefined && query.sort !== '') {
      if (
        typeof query.sort !== 'string' ||
        !Object.prototype.hasOwnProperty.call(ALLOWED_LEAD_SORT_FIELDS, query.sort)
      ) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_LEAD_SORT_FIELDS).join(', ')}.`,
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

const ALLOWED_LINK_COMPANY_KEYS = new Set(['company', 'contact']);

/**
 * Validates PATCH /api/v1/leads/:id/link-company request body.
 */
export function validateLinkCompanyBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_LINK_COMPANY_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    if (body.company === undefined || body.company === null) {
      errors.push({ field: 'company', message: 'Company is required.' });
    } else {
      const companyId = validateOptionalObjectIdField(body.company, 'company', errors);
      if (companyId) {
        validated.company = companyId;
      }
    }

    if (body.contact !== undefined) {
      validated.contact = validateOptionalObjectIdField(body.contact, 'contact', errors);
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

const ALLOWED_ATTRIBUTE_CAMPAIGN_KEYS = new Set(['campaign']);

/**
 * Validates PATCH /api/v1/leads/:id/campaign request body.
 */
export function validateAttributeCampaignBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_ATTRIBUTE_CAMPAIGN_KEYS);

    if (!Object.prototype.hasOwnProperty.call(req.body, 'campaign')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', [
        { field: 'campaign', message: 'campaign is required (ObjectId string or null).' },
      ]);
    }

    const errors = [];
    const campaign = validateOptionalObjectIdField(req.body.campaign, 'campaign', errors);

    if (errors.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
    }

    req.validatedBody = { campaign };
    return next();
  } catch (err) {
    return next(err);
  }
}
