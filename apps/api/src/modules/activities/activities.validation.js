import { AppError } from '../../shared/AppError.js';
import { isValidEmail } from '../contacts/contact.model.js';

const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;
import { ACTIVITY_EVENT_TYPES, CLIENT_INGESTABLE_EVENT_TYPES } from '../intent/intent.rules.js';
import { isValidUuid } from './activity.model.js';

const CLIENT_EVENT_SET = new Set(CLIENT_INGESTABLE_EVENT_TYPES);

const ALLOWED_INGEST_KEYS = new Set([
  'visitorId',
  'sessionId',
  'eventType',
  'idempotencyKey',
  'demoCompanyId',
  'pageUrl',
  'metadata',
]);

const ALLOWED_LIST_QUERY_KEYS = new Set(['eventType', 'page', 'limit']);

const ALLOWED_METADATA_KEYS_BY_EVENT = Object.freeze({
  [ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.PRODUCT_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.PRICING_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD]: new Set(['brochureName', 'brochureVersion']),
  [ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION]: new Set([
    'contactName',
    'contactEmail',
    'companyName',
    'enquirySubject',
    'enquiryMessage',
  ]),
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

function validateOptionalString(value, fieldName, maxLength, errors) {
  if (value === undefined || value === null || value === '') {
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

function validateMetadataForEvent(eventType, rawMetadata, errors) {
  if (rawMetadata === undefined || rawMetadata === null) {
    if (
      eventType === ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD ||
      eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION
    ) {
      errors.push({ field: 'metadata', message: `metadata is required for ${eventType}.` });
    }
    return {};
  }

  if (typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    errors.push({ field: 'metadata', message: 'metadata must be a JSON object.' });
    return {};
  }

  const allowedMetaKeys = ALLOWED_METADATA_KEYS_BY_EVENT[eventType];
  if (allowedMetaKeys) {
    const unexpectedMeta = Object.keys(rawMetadata).filter((k) => !allowedMetaKeys.has(k));
    if (unexpectedMeta.length > 0) {
      for (const key of unexpectedMeta) {
        errors.push({
          field: `metadata.${key}`,
          message: `Metadata field "${key}" is not allowed for eventType "${eventType}".`,
        });
      }
      return {};
    }
  }

  const clean = {};

  if (
    eventType === ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT ||
    eventType === ACTIVITY_EVENT_TYPES.PRODUCT_VISIT ||
    eventType === ACTIVITY_EVENT_TYPES.PRICING_VISIT
  ) {
    const pageTitle = validateOptionalString(
      rawMetadata.pageTitle,
      'metadata.pageTitle',
      120,
      errors
    );
    const referrer = validateOptionalString(rawMetadata.referrer, 'metadata.referrer', 250, errors);
    if (pageTitle !== undefined) clean.pageTitle = pageTitle;
    if (referrer !== undefined) clean.referrer = referrer;
  } else if (eventType === ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD) {
    const brochureName = validateRequiredString(
      rawMetadata.brochureName,
      'metadata.brochureName',
      120,
      errors
    );
    const brochureVersion = validateOptionalString(
      rawMetadata.brochureVersion,
      'metadata.brochureVersion',
      30,
      errors
    );
    if (brochureName !== undefined) clean.brochureName = brochureName;
    if (brochureVersion !== undefined) clean.brochureVersion = brochureVersion;
  } else if (eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
    const contactName = validateRequiredString(
      rawMetadata.contactName,
      'metadata.contactName',
      100,
      errors
    );
    if (contactName !== undefined) clean.contactName = contactName;

    if (typeof rawMetadata.contactEmail !== 'string' || !isValidEmail(rawMetadata.contactEmail)) {
      errors.push({
        field: 'metadata.contactEmail',
        message: 'A valid metadata.contactEmail is required.',
      });
    } else {
      clean.contactEmail = rawMetadata.contactEmail.trim().toLowerCase();
    }

    const companyName = validateOptionalString(
      rawMetadata.companyName,
      'metadata.companyName',
      150,
      errors
    );
    const enquirySubject = validateOptionalString(
      rawMetadata.enquirySubject,
      'metadata.enquirySubject',
      150,
      errors
    );
    const enquiryMessage = validateOptionalString(
      rawMetadata.enquiryMessage,
      'metadata.enquiryMessage',
      1000,
      errors
    );
    if (companyName !== undefined) clean.companyName = companyName;
    if (enquirySubject !== undefined) clean.enquirySubject = enquirySubject;
    if (enquiryMessage !== undefined) clean.enquiryMessage = enquiryMessage;
  }

  return clean;
}

/**
 * Validates POST /api/v1/activities/ingest payloads.
 */
export function validateIngestActivityBody(req, _res, next) {
  ensurePlainObject(req.body);
  rejectUnexpectedKeys(req.body, ALLOWED_INGEST_KEYS, 'request body');

  const errors = [];
  const { visitorId, sessionId, eventType, idempotencyKey, demoCompanyId, pageUrl, metadata } =
    req.body;

  if (!isValidUuid(visitorId)) {
    errors.push({ field: 'visitorId', message: 'visitorId must be a valid UUID.' });
  }

  if (!isValidUuid(sessionId)) {
    errors.push({ field: 'sessionId', message: 'sessionId must be a valid UUID.' });
  }

  if (typeof eventType !== 'string' || !CLIENT_EVENT_SET.has(eventType)) {
    errors.push({
      field: 'eventType',
      message: `eventType must be one of: ${CLIENT_INGESTABLE_EVENT_TYPES.join(', ')}.`,
    });
  }

  const validIdempotencyKey = validateRequiredString(
    idempotencyKey,
    'idempotencyKey',
    256,
    errors
  );

  let resolvedDemoCompanyId = null;
  if (demoCompanyId !== undefined && demoCompanyId !== null && demoCompanyId !== '') {
    if (typeof demoCompanyId !== 'string' || !OBJECT_ID_REGEX.test(demoCompanyId.trim())) {
      errors.push({
        field: 'demoCompanyId',
        message: 'demoCompanyId must be a valid 24-character ObjectId.',
      });
    } else {
      resolvedDemoCompanyId = demoCompanyId.trim();
    }
  }

  if (
    typeof eventType === 'string' &&
    CLIENT_EVENT_SET.has(eventType) &&
    eventType !== ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION &&
    !resolvedDemoCompanyId
  ) {
    errors.push({
      field: 'demoCompanyId',
      message: 'demoCompanyId is required for non-contact activity events.',
    });
  }

  const validPageUrl = validateOptionalString(pageUrl, 'pageUrl', 500, errors);

  let cleanMetadata = {};
  if (typeof eventType === 'string' && CLIENT_EVENT_SET.has(eventType)) {
    cleanMetadata = validateMetadataForEvent(eventType, metadata, errors);
  }

  if (errors.length > 0) {
    return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed.', errors));
  }

  req.validatedBody = {
    visitorId: visitorId.trim(),
    sessionId: sessionId.trim(),
    eventType,
    idempotencyKey: validIdempotencyKey,
    demoCompanyId: resolvedDemoCompanyId,
    ...(validPageUrl !== undefined ? { pageUrl: validPageUrl } : {}),
    metadata: cleanMetadata,
  };

  return next();
}

/**
 * Validates GET /api/v1/companies/:id/activities query parameters.
 */
export function validateListCompanyActivitiesQuery(req, _res, next) {
  ensurePlainObject(req.query || {}, 'Query parameters must be a plain object.');
  rejectUnexpectedKeys(req.query || {}, ALLOWED_LIST_QUERY_KEYS, 'query parameters');

  const errors = [];
  const query = req.query || {};
  const validated = {
    page: 1,
    limit: 20,
  };

  if (query.eventType !== undefined && query.eventType !== '') {
    const allowedAll = new Set([...CLIENT_INGESTABLE_EVENT_TYPES, ACTIVITY_EVENT_TYPES.REPEATED_VISIT]);
    if (typeof query.eventType !== 'string' || !allowedAll.has(query.eventType)) {
      errors.push({
        field: 'eventType',
        message: `eventType must be one of: ${Array.from(allowedAll).join(', ')}.`,
      });
    } else {
      validated.eventType = query.eventType;
    }
  }

  if (query.page !== undefined) {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      errors.push({ field: 'page', message: 'page must be a positive integer.' });
    } else {
      validated.page = parsedPage;
    }
  }

  if (query.limit !== undefined) {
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
}
