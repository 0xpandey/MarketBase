import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { VALID_TASK_PRIORITIES, VALID_TASK_STATUSES } from './task.model.js';

const ALLOWED_CREATE_KEYS = new Set([
  'title',
  'description',
  'company',
  'lead',
  'assignedTo',
  'dueDate',
  'priority',
]);

const ALLOWED_UPDATE_KEYS = new Set([
  'title',
  'description',
  'company',
  'lead',
  'assignedTo',
  'dueDate',
  'priority',
  'status',
]);

const ALLOWED_LIST_QUERY_KEYS = new Set([
  'status',
  'priority',
  'assignedTo',
  'company',
  'lead',
  'overdue',
  'dueSoon',
  'search',
  'sort',
  'page',
  'limit',
]);

export const ALLOWED_TASK_SORT_FIELDS = Object.freeze({
  dueDate: { dueDate: 1, _id: 1 },
  '-dueDate': { dueDate: -1, _id: -1 },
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

function validateOptionalObjectId(value, fieldName, errors) {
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

function parseIsoDateField(value, fieldName, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push({ field: fieldName, message: `${fieldName} must be a valid ISO-8601 date string.` });
    return undefined;
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    errors.push({ field: fieldName, message: `${fieldName} must be a valid date.` });
    return undefined;
  }
  return parsed;
}

function parseBooleanQueryParam(value, fieldName, errors) {
  if (value === 'true' || value === true) {
    return true;
  }
  if (value === 'false' || value === false) {
    return false;
  }
  errors.push({ field: fieldName, message: `${fieldName} must be true or false.` });
  return undefined;
}

/**
 * Validates POST /api/v1/tasks request body.
 */
export function validateCreateTaskBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_CREATE_KEYS);

    const body = req.body;
    const errors = [];
    const validated = {};

    if (typeof body.title !== 'string' || !body.title.trim()) {
      errors.push({ field: 'title', message: 'Task title is required.' });
    } else if (body.title.trim().length > 160) {
      errors.push({ field: 'title', message: 'Task title must be at most 160 characters.' });
    } else {
      validated.title = body.title.trim();
    }

    if (body.description !== undefined) {
      if (typeof body.description !== 'string') {
        errors.push({ field: 'description', message: 'Description must be a string.' });
      } else if (body.description.trim().length > 1000) {
        errors.push({ field: 'description', message: 'Description must be at most 1000 characters.' });
      } else {
        validated.description = body.description.trim();
      }
    }

    if (body.company !== undefined) {
      const companyId = validateOptionalObjectId(body.company, 'company', errors);
      if (companyId !== undefined) {
        validated.company = companyId;
      }
    }

    if (body.lead !== undefined) {
      const leadId = validateOptionalObjectId(body.lead, 'lead', errors);
      if (leadId !== undefined) {
        validated.lead = leadId;
      }
    }

    if (!validated.company && !validated.lead) {
      errors.push({
        field: 'company',
        message: 'At least one of company or lead is required.',
      });
    }

    if (body.assignedTo !== undefined) {
      if (typeof body.assignedTo !== 'string' || !body.assignedTo.trim()) {
        errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
      } else {
        try {
          validated.assignedTo = assertValidObjectId(body.assignedTo.trim(), 'assignedTo');
        } catch {
          errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
        }
      }
    }

    if (body.dueDate === undefined || body.dueDate === null) {
      errors.push({ field: 'dueDate', message: 'Due date is required.' });
    } else {
      const parsedDate = parseIsoDateField(body.dueDate, 'dueDate', errors);
      if (parsedDate) {
        validated.dueDate = parsedDate;
      }
    }

    if (body.priority !== undefined) {
      if (typeof body.priority !== 'string' || !VALID_TASK_PRIORITIES.includes(body.priority)) {
        errors.push({
          field: 'priority',
          message: `priority must be one of: ${VALID_TASK_PRIORITIES.join(', ')}.`,
        });
      } else {
        validated.priority = body.priority;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid task payload.', errors);
    }

    req.validatedBody = validated;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Validates PATCH /api/v1/tasks/:id request body.
 */
export function validateUpdateTaskBody(req, _res, next) {
  try {
    ensurePlainObject(req.body);
    rejectUnexpectedKeys(req.body, ALLOWED_UPDATE_KEYS);

    const body = req.body;
    if (Object.keys(body).length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'At least one updatable field is required.');
    }

    const errors = [];
    const validated = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        errors.push({ field: 'title', message: 'Task title cannot be empty.' });
      } else if (body.title.trim().length > 160) {
        errors.push({ field: 'title', message: 'Task title must be at most 160 characters.' });
      } else {
        validated.title = body.title.trim();
      }
    }

    if (body.description !== undefined) {
      if (typeof body.description !== 'string') {
        errors.push({ field: 'description', message: 'Description must be a string.' });
      } else if (body.description.trim().length > 1000) {
        errors.push({ field: 'description', message: 'Description must be at most 1000 characters.' });
      } else {
        validated.description = body.description.trim();
      }
    }

    if (body.company !== undefined) {
      const companyId = validateOptionalObjectId(body.company, 'company', errors);
      if (companyId !== undefined) {
        validated.company = companyId;
      }
    }

    if (body.lead !== undefined) {
      const leadId = validateOptionalObjectId(body.lead, 'lead', errors);
      if (leadId !== undefined) {
        validated.lead = leadId;
      }
    }

    if (body.assignedTo !== undefined) {
      if (typeof body.assignedTo !== 'string' || !body.assignedTo.trim()) {
        errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
      } else {
        try {
          validated.assignedTo = assertValidObjectId(body.assignedTo.trim(), 'assignedTo');
        } catch {
          errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
        }
      }
    }

    if (body.dueDate !== undefined) {
      const parsedDate = parseIsoDateField(body.dueDate, 'dueDate', errors);
      if (parsedDate) {
        validated.dueDate = parsedDate;
      }
    }

    if (body.priority !== undefined) {
      if (typeof body.priority !== 'string' || !VALID_TASK_PRIORITIES.includes(body.priority)) {
        errors.push({
          field: 'priority',
          message: `priority must be one of: ${VALID_TASK_PRIORITIES.join(', ')}.`,
        });
      } else {
        validated.priority = body.priority;
      }
    }

    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_TASK_STATUSES.includes(body.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_TASK_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = body.status;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid task update payload.', errors);
    }

    req.validatedBody = validated;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Validates GET /api/v1/tasks query parameters.
 */
export function validateListTasksQuery(req, _res, next) {
  try {
    const query = req.query || {};
    rejectUnexpectedKeys(query, ALLOWED_LIST_QUERY_KEYS);

    const errors = [];
    const validated = {
      page: 1,
      limit: 20,
      sort: 'dueDate',
    };

    if (query.status !== undefined) {
      if (typeof query.status !== 'string' || !VALID_TASK_STATUSES.includes(query.status)) {
        errors.push({
          field: 'status',
          message: `status must be one of: ${VALID_TASK_STATUSES.join(', ')}.`,
        });
      } else {
        validated.status = query.status;
      }
    }

    if (query.priority !== undefined) {
      if (typeof query.priority !== 'string' || !VALID_TASK_PRIORITIES.includes(query.priority)) {
        errors.push({
          field: 'priority',
          message: `priority must be one of: ${VALID_TASK_PRIORITIES.join(', ')}.`,
        });
      } else {
        validated.priority = query.priority;
      }
    }

    if (query.assignedTo !== undefined) {
      if (typeof query.assignedTo !== 'string' || !query.assignedTo.trim()) {
        errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
      } else {
        try {
          validated.assignedTo = assertValidObjectId(query.assignedTo.trim(), 'assignedTo');
        } catch {
          errors.push({ field: 'assignedTo', message: 'assignedTo must be a valid ObjectId.' });
        }
      }
    }

    if (query.company !== undefined) {
      if (typeof query.company !== 'string' || !query.company.trim()) {
        errors.push({ field: 'company', message: 'company must be a valid ObjectId.' });
      } else {
        try {
          validated.company = assertValidObjectId(query.company.trim(), 'company');
        } catch {
          errors.push({ field: 'company', message: 'company must be a valid ObjectId.' });
        }
      }
    }

    if (query.lead !== undefined) {
      if (typeof query.lead !== 'string' || !query.lead.trim()) {
        errors.push({ field: 'lead', message: 'lead must be a valid ObjectId.' });
      } else {
        try {
          validated.lead = assertValidObjectId(query.lead.trim(), 'lead');
        } catch {
          errors.push({ field: 'lead', message: 'lead must be a valid ObjectId.' });
        }
      }
    }

    if (query.overdue !== undefined) {
      const parsed = parseBooleanQueryParam(query.overdue, 'overdue', errors);
      if (parsed !== undefined) {
        validated.overdue = parsed;
      }
    }

    if (query.dueSoon !== undefined) {
      const parsed = parseBooleanQueryParam(query.dueSoon, 'dueSoon', errors);
      if (parsed !== undefined) {
        validated.dueSoon = parsed;
      }
    }

    if (query.search !== undefined) {
      if (typeof query.search !== 'string') {
        errors.push({ field: 'search', message: 'search must be a string.' });
      } else if (query.search.trim().length > 100) {
        errors.push({ field: 'search', message: 'search must be at most 100 characters.' });
      } else if (query.search.trim()) {
        validated.search = query.search.trim();
      }
    }

    if (query.sort !== undefined) {
      if (typeof query.sort !== 'string' || !ALLOWED_TASK_SORT_FIELDS[query.sort]) {
        errors.push({
          field: 'sort',
          message: `sort must be one of: ${Object.keys(ALLOWED_TASK_SORT_FIELDS).join(', ')}.`,
        });
      } else {
        validated.sort = query.sort;
      }
    }

    if (query.page !== undefined) {
      const page = Number(query.page);
      if (!Number.isInteger(page) || page < 1) {
        errors.push({ field: 'page', message: 'page must be a positive integer.' });
      } else {
        validated.page = page;
      }
    }

    if (query.limit !== undefined) {
      const limit = Number(query.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 100.' });
      } else {
        validated.limit = limit;
      }
    }

    if (errors.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid task query parameters.', errors);
    }

    req.validatedQuery = validated;
    next();
  } catch (err) {
    next(err);
  }
}
