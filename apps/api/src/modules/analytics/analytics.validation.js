import { AppError } from '../../shared/AppError.js';
import { VALID_ACTIVITY_EVENT_TYPES } from '../intent/intent.rules.js';

export const ANALYTICS_RANGES = Object.freeze({
  LAST_7_DAYS: '7d',
  LAST_30_DAYS: '30d',
  LAST_90_DAYS: '90d',
  THIS_YEAR: 'this_year',
  CUSTOM: 'custom',
});

export const VALID_ANALYTICS_RANGES = Object.freeze(Object.values(ANALYTICS_RANGES));

const MAX_CUSTOM_RANGE_DAYS = 366;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

const BASE_ANALYTICS_QUERY_KEYS = new Set(['range', 'startDate', 'endDate']);
const ACTIVITIES_QUERY_KEYS = new Set(['range', 'startDate', 'endDate', 'page', 'limit', 'eventType']);

function rejectUnexpectedKeys(query, allowedKeys) {
  const unexpected = Object.keys(query).filter((key) => !allowedKeys.has(key));
  if (unexpected.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Unexpected query parameters.',
      unexpected.map((field) => ({
        field,
        message: `Query parameter "${field}" is not allowed.`,
      }))
    );
  }
}

function parseStrictIsoDate(raw, fieldName, { endOfDayIfDateOnly = false } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a valid ISO date string.`, [
      { field: fieldName, message: `${fieldName} must be a valid ISO date string.` },
    ]);
  }

  const trimmed = raw.trim();

  if (DATE_ONLY_REGEX.test(trimmed)) {
    const [year, month, day] = trimmed.split('-').map(Number);
    const parsed = endOfDayIfDateOnly
      ? new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
      : new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} is not a valid calendar date.`, [
        { field: fieldName, message: `${fieldName} is not a valid calendar date.` },
      ]);
    }
    return parsed;
  }

  if (ISO_DATETIME_REGEX.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} is not a valid ISO timestamp.`, [
        { field: fieldName, message: `${fieldName} is not a valid ISO timestamp.` },
      ]);
    }
    return parsed;
  }

  throw new AppError(
    400,
    'VALIDATION_ERROR',
    `${fieldName} must be in YYYY-MM-DD or ISO-8601 format.`,
    [{ field: fieldName, message: `${fieldName} must be in YYYY-MM-DD or ISO-8601 format.` }]
  );
}

/**
 * Resolves and validates date-range parameters in UTC.
 * Rejects non-string values (NoSQL operator objects, duplicate array params),
 * future start dates, inverted ranges, and ranges exceeding 366 days.
 */
function parseAnalyticsDateRange(query) {
  const now = new Date();
  const rawRange = query.range === undefined ? ANALYTICS_RANGES.LAST_30_DAYS : query.range;

  if (typeof rawRange !== 'string' || !VALID_ANALYTICS_RANGES.includes(rawRange)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid analytics range.', [
      {
        field: 'range',
        message: `range must be one of: ${VALID_ANALYTICS_RANGES.join(', ')}.`,
      },
    ]);
  }

  if (rawRange !== ANALYTICS_RANGES.CUSTOM) {
    if (query.startDate !== undefined || query.endDate !== undefined) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'startDate and endDate can only be used when range is "custom".',
        [
          {
            field: 'range',
            message: 'Set range=custom when providing startDate and endDate.',
          },
        ]
      );
    }

    if (rawRange === ANALYTICS_RANGES.LAST_7_DAYS) {
      const startDate = new Date(now.getTime() - 7 * MS_PER_DAY);
      const prevStartDate = new Date(startDate.getTime() - 7 * MS_PER_DAY);
      return {
        range: rawRange,
        startDate,
        endDate: now,
        prevStartDate,
        prevEndDate: startDate,
        comparisonValid: true,
        comparisonReason: null,
        granularity: 'day',
      };
    }

    if (rawRange === ANALYTICS_RANGES.LAST_30_DAYS) {
      const startDate = new Date(now.getTime() - 30 * MS_PER_DAY);
      const prevStartDate = new Date(startDate.getTime() - 30 * MS_PER_DAY);
      return {
        range: rawRange,
        startDate,
        endDate: now,
        prevStartDate,
        prevEndDate: startDate,
        comparisonValid: true,
        comparisonReason: null,
        granularity: 'day',
      };
    }

    if (rawRange === ANALYTICS_RANGES.LAST_90_DAYS) {
      const startDate = new Date(now.getTime() - 90 * MS_PER_DAY);
      const prevStartDate = new Date(startDate.getTime() - 90 * MS_PER_DAY);
      return {
        range: rawRange,
        startDate,
        endDate: now,
        prevStartDate,
        prevEndDate: startDate,
        comparisonValid: true,
        comparisonReason: null,
        granularity: 'month',
      };
    }

    // THIS_YEAR (UTC year-to-date — incomplete period, comparison omitted)
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
    return {
      range: rawRange,
      startDate,
      endDate: now,
      prevStartDate: null,
      prevEndDate: null,
      comparisonValid: false,
      comparisonReason:
        'Previous period comparison is omitted for year-to-date because the current year is incomplete.',
      granularity: 'month',
    };
  }

  // Custom range validation
  if (query.startDate === undefined || query.endDate === undefined) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Both startDate and endDate are required for custom range.',
      [
        {
          field: 'startDate',
          message: 'startDate and endDate are required when range=custom.',
        },
      ]
    );
  }

  const startDate = parseStrictIsoDate(query.startDate, 'startDate', { endOfDayIfDateOnly: false });
  const endDate = parseStrictIsoDate(query.endDate, 'endDate', { endOfDayIfDateOnly: true });

  if (startDate.getTime() > endDate.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'startDate must be on or before endDate.', [
      { field: 'startDate', message: 'startDate cannot be after endDate.' },
    ]);
  }

  if (startDate.getTime() > now.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'startDate cannot be in the future.', [
      { field: 'startDate', message: 'startDate cannot be in the future.' },
    ]);
  }

  const durationMs = endDate.getTime() - startDate.getTime();
  if (durationMs > MAX_CUSTOM_RANGE_DAYS * MS_PER_DAY) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Custom date range cannot exceed ${MAX_CUSTOM_RANGE_DAYS} days.`,
      [
        {
          field: 'endDate',
          message: `Date range must not exceed ${MAX_CUSTOM_RANGE_DAYS} days.`,
        },
      ]
    );
  }

  const isIncompleteFutureEnd = endDate.getTime() > now.getTime();
  const prevStartDate = isIncompleteFutureEnd ? null : new Date(startDate.getTime() - durationMs - 1);
  const prevEndDate = isIncompleteFutureEnd ? null : startDate;

  return {
    range: rawRange,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    comparisonValid: !isIncompleteFutureEnd,
    comparisonReason: isIncompleteFutureEnd
      ? 'Previous period comparison is omitted when endDate extends into the future.'
      : null,
    granularity: durationMs > 60 * MS_PER_DAY ? 'month' : 'day',
  };
}

function parsePositiveInt(raw, fieldName, { defaultValue, min = 1, max = 50 }) {
  if (raw === undefined) {
    return defaultValue;
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a positive integer.`, [
      { field: fieldName, message: `${fieldName} must be an integer between ${min} and ${max}.` },
    ]);
  }
  const num = Number(raw.trim());
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `${fieldName} must be between ${min} and ${max}.`,
      [{ field: fieldName, message: `${fieldName} must be between ${min} and ${max}.` }]
    );
  }
  return num;
}

export function validateAnalyticsRangeQuery(req, _res, next) {
  rejectUnexpectedKeys(req.query, BASE_ANALYTICS_QUERY_KEYS);
  req.validatedQuery = parseAnalyticsDateRange(req.query);
  next();
}

export function validateAnalyticsActivitiesQuery(req, _res, next) {
  rejectUnexpectedKeys(req.query, ACTIVITIES_QUERY_KEYS);
  const dateRange = parseAnalyticsDateRange(req.query);
  const page = parsePositiveInt(req.query.page, 'page', {
    defaultValue: 1,
    min: 1,
    max: 10000,
  });
  const limit = parsePositiveInt(req.query.limit, 'limit', {
    defaultValue: 20,
    min: 1,
    max: 50,
  });

  let eventType;
  if (req.query.eventType !== undefined && req.query.eventType !== '') {
    if (
      typeof req.query.eventType !== 'string' ||
      !VALID_ACTIVITY_EVENT_TYPES.includes(req.query.eventType)
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid eventType filter.', [
        {
          field: 'eventType',
          message: `eventType must be one of: ${VALID_ACTIVITY_EVENT_TYPES.join(', ')}.`,
        },
      ]);
    }
    eventType = req.query.eventType;
  }

  req.validatedQuery = {
    ...dateRange,
    page,
    limit,
    eventType,
  };
  next();
}
