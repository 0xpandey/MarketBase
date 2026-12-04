import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { VALID_COMPANY_SIZES } from '../companies/company.model.js';
import { VALID_CAMPAIGN_CHANNELS, VALID_CAMPAIGN_STATUSES } from './campaign.model.js';
import { VALID_ENROLLMENT_STATUSES } from './campaignAccount.model.js';

const ALLOWED_CREATE_KEYS = new Set([
  'name',
  'description',
  'channel',
  'audienceCriteria',
  'targetLeadCount',
  'startDate',
  'endDate',
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'name',
  'description',
  'channel',
  'audienceCriteria',
  'targetLeadCount',
  'startDate',
  'endDate',
]);

const ALLOWED_AUDIENCE_KEYS = new Set([
  'industry',
  'country',
  'minIntentScore',
  'companySizes',
]);

const ALLOWED_STATUS_KEYS = new Set(['status']);

const ALLOWED_LIST_QUERY_KEYS = new Set([
  'status',
  'channel',
  'search',
  'sort',
  'page',
  'limit',
]);

const ALLOWED_ENROLL_KEYS = new Set(['companyIds', 'applyCriteria']);
const ALLOWED_ACCOUNT_STATUS_KEYS = new Set(['enrollmentStatus']);
const ALLOWED_LIST_ACCOUNTS_QUERY_KEYS = new Set(['enrollmentStatus', 'search', 'page', 'limit']);
const ALLOWED_ATTRIBUTION_CANDIDATES_QUERY_KEYS = new Set(['search', 'source', 'page', 'limit']);

export const ALLOWED_CAMPAIGN_SORT_FIELDS = Object.freeze({
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  updatedAt: { updatedAt: 1 },
  '-updatedAt': { updatedAt: -1 },
  startDate: { startDate: 1, _id: 1 },
  '-startDate': { startDate: -1, _id: -1 },
  name: { name: 1, _id: 1 },
  '-name': { name: -1, _id: -1 },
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

function validateAudienceCriteria(raw, errors) {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({
      field: 'audienceCriteria',
      message: 'audienceCriteria must be an object.',
    });
    return undefined;
  }

  const unexpected = Object.keys(raw).filter((k) => !ALLOWED_AUDIENCE_KEYS.has(k));
  if (unexpected.length > 0) {
    for (const key of unexpected) {
      errors.push({
        field: `audienceCriteria.${key}`,
        message: `Field "${key}" is not allowed in audienceCriteria.`,
      });
    }
    return undefined;
  }

  const sanitized = {};

  if (raw.industry !== undefined && raw.industry !== null && raw.industry !== '') {
    if (typeof raw.industry !== 'string') {
      errors.push({ field: 'audienceCriteria.industry', message: 'industry must be a string.' });
    } else if (raw.industry.trim().length > 100) {
      errors.push({
        field: 'audienceCriteria.industry',
        message: 'industry must be at most 100 characters.',
      });
    } else {
      sanitized.industry = raw.industry.trim();
    }
  }

  if (raw.country !== undefined && raw.country !== null && raw.country !== '') {
    if (typeof raw.country !== 'string') {
      errors.push({ field: 'audienceCriteria.country', message: 'country must be a string.' });
    } else if (raw.country.trim().length > 100) {
      errors.push({
        field: 'audienceCriteria.country',
        message: 'country must be at most 100 characters.',
      });
    } else {
      sanitized.country = raw.country.trim();
    }
  }

  if (raw.minIntentScore !== undefined && raw.minIntentScore !== null && raw.minIntentScore !== '') {
    if (
      typeof raw.minIntentScore !== 'number' ||
      !Number.isFinite(raw.minIntentScore) ||
      raw.minIntentScore < 0 ||
      raw.minIntentScore > 100
    ) {
      errors.push({
        field: 'audienceCriteria.minIntentScore',
        message: 'minIntentScore must be a finite number between 0 and 100.',
      });
    } else {
      sanitized.minIntentScore = raw.minIntentScore;
    }
  }

  if (raw.companySizes !== undefined && raw.companySizes !== null) {
    if (!Array.isArray(raw.companySizes)) {
      errors.push({
        field: 'audienceCriteria.companySizes',
        message: 'companySizes must be an array.',
      });
    } else {
      const invalidSize = raw.companySizes.find(
        (s) => typeof s !== 'string' || !VALID_COMPANY_SIZES.includes(s)
      );
      if (invalidSize !== undefined) {
        errors.push({
          field: 'audienceCriteria.companySizes',
          message: `companySizes entries must be one of: ${VALID_COMPANY_SIZES.join(', ')}.`,
        });
      } else if (raw.companySizes.length > 0) {
        sanitized.companySizes = [...new Set(raw.companySizes)];
      }
    }
  }

  return sanitized;
}

function parseOptionalDate(raw, fieldName, errors) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    errors.push({ field: fieldName, message: `${fieldName} must be an ISO date string or null.` });
    return undefined;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    errors.push({ field: fieldName, message: `${fieldName} must be a valid date.` });
    return undefined;
  }
  return date;
}

export function validateCreateCampaignBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    if (typeof body.name !== 'string' || !body.name.trim()) {
      errors.push({ field: 'name', message: 'Campaign name is required.' });
    } else if (body.name.trim().length > 150) {
      errors.push({ field: 'name', message: 'Campaign name must be at most 150 characters.' });
    } else {
      validated.name = body.name.trim();
    }

    if (body.description !== undefined && body.description !== null) {
      if (typeof body.description !== 'string') {
        errors.push({ field: 'description', message: 'description must be a string.' });
      } else if (body.description.trim().length > 1000) {
        errors.push({
          field: 'description',
          message: 'description must be at most 1000 characters.',
        });
      } else {
        validated.description = body.description.trim();
      }
    }

    if (typeof body.channel !== 'string' || !VALID_CAMPAIGN_CHANNELS.includes(body.channel)) {
      errors.push({
        field: 'channel',
        message: `channel must be one of: ${VALID_CAMPAIGN_CHANNELS.join(', ')}.`,
      });
    } else {
      validated.channel = body.channel;
    }

    const criteria = validateAudienceCriteria(body.audienceCriteria, errors);
    if (criteria !== undefined) {
      validated.audienceCriteria = criteria;
    }

    if (body.targetLeadCount !== undefined && body.targetLeadCount !== null) {
      if (!Number.isInteger(body.targetLeadCount) || body.targetLeadCount < 1) {
        errors.push({
          field: 'targetLeadCount',
          message: 'targetLeadCount must be an integer >= 1.',
        });
      } else {
        validated.targetLeadCount = body.targetLeadCount;
      }
    }

    const startDate = parseOptionalDate(body.startDate, 'startDate', errors);
    const endDate = parseOptionalDate(body.endDate, 'endDate', errors);
    if (startDate !== undefined) validated.startDate = startDate;
    if (endDate !== undefined) validated.endDate = endDate;

    if (startDate && endDate && endDate < startDate) {
      errors.push({
        field: 'endDate',
        message: 'endDate must be on or after startDate.',
      });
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

export function validateUpdateCampaignBody(req, _res, next) {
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
      if (typeof body.name !== 'string' || !body.name.trim()) {
        errors.push({ field: 'name', message: 'Campaign name must be a non-empty string.' });
      } else if (body.name.trim().length > 150) {
        errors.push({ field: 'name', message: 'Campaign name must be at most 150 characters.' });
      } else {
        validated.name = body.name.trim();
      }
    }

    if (body.description !== undefined) {
      if (body.description === null) {
        validated.description = '';
      } else if (typeof body.description !== 'string') {
        errors.push({ field: 'description', message: 'description must be a string.' });
      } else if (body.description.trim().length > 1000) {
        errors.push({
          field: 'description',
          message: 'description must be at most 1000 characters.',
        });
      } else {
        validated.description = body.description.trim();
      }
    }

    if (body.channel !== undefined) {
      if (typeof body.channel !== 'string' || !VALID_CAMPAIGN_CHANNELS.includes(body.channel)) {
        errors.push({
          field: 'channel',
          message: `channel must be one of: ${VALID_CAMPAIGN_CHANNELS.join(', ')}.`,
        });
      } else {
        validated.channel = body.channel;
      }
    }

    if (body.audienceCriteria !== undefined) {
      const criteria = validateAudienceCriteria(body.audienceCriteria, errors);
      if (criteria !== undefined) {
        validated.audienceCriteria = criteria;
      }
    }

    if (body.targetLeadCount !== undefined) {
      if (body.targetLeadCount === null) {
        validated.targetLeadCount = null;
      } else if (!Number.isInteger(body.targetLeadCount) || body.targetLeadCount < 1) {
        errors.push({
          field: 'targetLeadCount',
          message: 'targetLeadCount must be an integer >= 1 or null.',
        });
      } else {
        validated.targetLeadCount = body.targetLeadCount;
      }
    }

    const startDate = parseOptionalDate(body.startDate, 'startDate', errors);
    const endDate = parseOptionalDate(body.endDate, 'endDate', errors);
    if (startDate !== undefined) validated.startDate = startDate;
    if (endDate !== undefined) validated.endDate = endDate;

    if (startDate && endDate && endDate < startDate) {
      errors.push({
        field: 'endDate',
        message: 'endDate must be on or after startDate.',
      });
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

export function validateCampaignStatusBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_STATUS_KEYS);

    const { status } = req.body;
    if (typeof status !== 'string' || !VALID_CAMPAIGN_STATUSES.includes(status)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', [
        {
          field: 'status',
          message: `status must be one of: ${VALID_CAMPAIGN_STATUSES.join(', ')}.`,
        },
      ]);
    }

    req.validatedBody = { status };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function validateListCampaignsQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_QUERY_KEYS, 'query parameters');

    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: '-updatedAt',
    };

    if (query.status !== undefined && query.status !== '') {
      if (typeof query.status !== 'string' || !VALID_CAMPAIGN_STATUSES.includes(query.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_CAMPAIGN_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = query.status;
      }
    }

    if (query.channel !== undefined && query.channel !== '') {
      if (typeof query.channel !== 'string' || !VALID_CAMPAIGN_CHANNELS.includes(query.channel)) {
        errors.push({
          field: 'channel',
          message: `channel must be one of: ${VALID_CAMPAIGN_CHANNELS.join(', ')}.`,
        });
      } else {
        validated.channel = query.channel;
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
        !Object.prototype.hasOwnProperty.call(ALLOWED_CAMPAIGN_SORT_FIELDS, query.sort)
      ) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_CAMPAIGN_SORT_FIELDS).join(', ')}.`,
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

export function validateEnrollAccountsBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_ENROLL_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    const hasCompanyIds = body.companyIds !== undefined;
    const hasApplyCriteria = body.applyCriteria !== undefined;

    if (!hasCompanyIds && !hasApplyCriteria) {
      errors.push({
        field: 'companyIds',
        message: 'Provide either companyIds or applyCriteria: true.',
      });
    }

    if (hasApplyCriteria) {
      if (typeof body.applyCriteria !== 'boolean') {
        errors.push({ field: 'applyCriteria', message: 'applyCriteria must be a boolean.' });
      } else if (body.applyCriteria === false && !hasCompanyIds) {
        errors.push({
          field: 'applyCriteria',
          message: 'applyCriteria must be true when companyIds is not provided.',
        });
      } else {
        validated.applyCriteria = body.applyCriteria;
      }
    }

    if (hasCompanyIds) {
      if (!Array.isArray(body.companyIds) || body.companyIds.length === 0) {
        errors.push({
          field: 'companyIds',
          message: 'companyIds must be a non-empty array of ObjectIds.',
        });
      } else if (body.companyIds.length > 100) {
        errors.push({
          field: 'companyIds',
          message: 'Cannot enroll more than 100 companies per request.',
        });
      } else {
        const cleanIds = [];
        for (let i = 0; i < body.companyIds.length; i += 1) {
          const id = body.companyIds[i];
          if (typeof id !== 'string') {
            errors.push({
              field: `companyIds[${i}]`,
              message: 'Each companyId must be a valid ObjectId string.',
            });
          } else {
            try {
              cleanIds.push(assertValidObjectId(id.trim(), `companyIds[${i}]`));
            } catch {
              errors.push({
                field: `companyIds[${i}]`,
                message: 'Each companyId must be a valid ObjectId.',
              });
            }
          }
        }
        if (cleanIds.length === body.companyIds.length) {
          validated.companyIds = [...new Set(cleanIds)];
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

export function validateUpdateAccountStatusBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_ACCOUNT_STATUS_KEYS);

    const { enrollmentStatus } = req.body;
    if (
      typeof enrollmentStatus !== 'string' ||
      !VALID_ENROLLMENT_STATUSES.includes(enrollmentStatus)
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', [
        {
          field: 'enrollmentStatus',
          message: `enrollmentStatus must be one of: ${VALID_ENROLLMENT_STATUSES.join(', ')}.`,
        },
      ]);
    }

    req.validatedBody = { enrollmentStatus };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function validateListCampaignAccountsQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_ACCOUNTS_QUERY_KEYS, 'query parameters');

    const errors = [];
    const validated = { page: 1, limit: 20 };

    if (query.enrollmentStatus !== undefined && query.enrollmentStatus !== '') {
      if (
        typeof query.enrollmentStatus !== 'string' ||
        !VALID_ENROLLMENT_STATUSES.includes(query.enrollmentStatus)
      ) {
        errors.push({
          field: 'enrollmentStatus',
          message: `enrollmentStatus must be one of: ${VALID_ENROLLMENT_STATUSES.join(', ')}.`,
        });
      } else {
        validated.enrollmentStatus = query.enrollmentStatus;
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

export function validateAttributionCandidatesQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_ATTRIBUTION_CANDIDATES_QUERY_KEYS, 'query parameters');

    const errors = [];
    const validated = { page: 1, limit: 20 };

    if (query.search !== undefined && query.search !== '') {
      if (typeof query.search !== 'string') {
        errors.push({ field: 'search', message: 'search must be a string.' });
      } else if (query.search.trim().length > 100) {
        errors.push({ field: 'search', message: 'search must be at most 100 characters.' });
      } else {
        validated.search = query.search.trim();
      }
    }

    if (query.source !== undefined && query.source !== '') {
      if (
        typeof query.source !== 'string' ||
        !['erp_enquiry', 'campaign', 'manual', 'outbound'].includes(query.source)
      ) {
        errors.push({
          field: 'source',
          message: 'source must be one of: erp_enquiry, campaign, manual, outbound.',
        });
      } else {
        validated.source = query.source;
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
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
        errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 50.' });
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
