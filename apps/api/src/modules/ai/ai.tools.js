import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { listCompanyActivities } from '../activities/activities.service.js';
import { hasPermission, PERMISSIONS } from '../auth/permissions.js';
import { getCompanyById, listCompanies } from '../companies/companies.service.js';
import { VALID_LEAD_STATUSES } from '../leads/lead.model.js';
import { listLeads } from '../leads/leads.service.js';
import { TASK_STATUSES } from '../tasks/task.model.js';
import { listTasks } from '../tasks/tasks.service.js';

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const VALID_LEAD_STATUS_SET = new Set(VALID_LEAD_STATUSES);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripControlChars(value) {
  return value.replace(CONTROL_CHARS_RE, ' ').trim();
}

function assertAllowedKeys(obj, allowedKeys, toolName) {
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Invalid argument key "${key}" for tool "${toolName}".`
      );
    }
    if (!allowedKeys.has(key)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Unexpected argument "${key}" for tool "${toolName}".`
      );
    }
  }
}

function parseOptionalString(value, field, maxLen = 100) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `Tool argument "${field}" must be a string.`);
  }
  const cleaned = stripControlChars(value);
  if (!cleaned) return undefined;
  if (cleaned.length > maxLen) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Tool argument "${field}" must be at most ${maxLen} characters.`
    );
  }
  return cleaned;
}

function parseOptionalInt(value, field, { min, max, defaultValue }) {
  if (value === undefined) return defaultValue;
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Tool argument "${field}" must be an integer between ${min} and ${max}.`
    );
  }
  return num;
}

function parseOptionalScore(value, field) {
  if (value === undefined) return undefined;
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num > 100) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Tool argument "${field}" must be a number between 0 and 100.`
    );
  }
  return num;
}

function sanitizeActivityMetadata(metadata) {
  if (!isPlainObject(metadata)) {
    return {};
  }
  const safe = {};
  if (typeof metadata.pageTitle === 'string') {
    safe.pageTitle = stripControlChars(metadata.pageTitle).slice(0, 120);
  }
  if (typeof metadata.brochureName === 'string') {
    safe.brochureName = stripControlChars(metadata.brochureName).slice(0, 120);
  }
  if (typeof metadata.companyName === 'string') {
    safe.companyName = stripControlChars(metadata.companyName).slice(0, 120);
  }
  if (typeof metadata.enquirySubject === 'string') {
    safe.enquirySubject = stripControlChars(metadata.enquirySubject).slice(0, 120);
  }
  return safe;
}

function assertToolPermission(actor, permission, toolName) {
  if (!actor || !hasPermission(actor.role, permission)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `You do not have permission to execute tool "${toolName}".`
    );
  }
}

/**
 * JSON-Schema tool definitions exposed to AI providers (read-only allowlist).
 */
export const AI_TOOL_DEFINITIONS = Object.freeze([
  {
    type: 'function',
    function: {
      name: 'getHighIntentCompanies',
      description:
        'List non-archived CRM companies sorted by highest buying intent score, optionally filtered by industry, country, and minimum intent score.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          industry: { type: 'string', description: 'Optional industry filter (e.g., Jewellery).' },
          country: { type: 'string', description: 'Optional country filter.' },
          minScore: {
            type: 'number',
            minimum: 0,
            maximum: 100,
            description: 'Optional minimum intent score (0-100).',
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'Maximum number of companies to return (1-20, default 10).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCompanyActivity',
      description: 'Fetch recent website and ERP activity events for a specific authorized company.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['companyId'],
        properties: {
          companyId: { type: 'string', description: 'MongoDB ObjectId of the company.' },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 25,
            description: 'Maximum number of activities to return (1-25, default 10).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCompanyDetails',
      description: 'Fetch detailed profile and buying intent summary for a specific authorized company.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['companyId'],
        properties: {
          companyId: { type: 'string', description: 'MongoDB ObjectId of the company.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getAssignedLeads',
      description:
        'List CRM leads visible to the authenticated user (scoped by role and ownership), optionally filtered by pipeline status.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          status: {
            type: 'string',
            enum: [...VALID_LEAD_STATUSES],
            description: 'Optional lead pipeline stage.',
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'Maximum number of leads to return (1-20, default 10).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getUpcomingTasks',
      description:
        'List open/in-progress CRM tasks due within the specified number of days (including overdue tasks) for authorized sales roles.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          daysAhead: {
            type: 'integer',
            minimum: 1,
            maximum: 90,
            description: 'Number of days ahead to look for upcoming tasks (1-90, default 7).',
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'Maximum number of tasks to return (1-20, default 10).',
          },
        },
      },
    },
  },
]);

export const APPROVED_AI_TOOL_NAMES = Object.freeze(
  AI_TOOL_DEFINITIONS.map((def) => def.function.name)
);

const TOOL_HANDLERS = {
  async getHighIntentCompanies(rawArgs, actor) {
    assertToolPermission(actor, PERMISSIONS.COMPANIES_READ, 'getHighIntentCompanies');
    const args = rawArgs === undefined ? {} : rawArgs;
    if (!isPlainObject(args)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool arguments must be an object.');
    }
    assertAllowedKeys(
      args,
      new Set(['industry', 'country', 'minScore', 'limit']),
      'getHighIntentCompanies'
    );

    const industry = parseOptionalString(args.industry, 'industry', 100);
    const country = parseOptionalString(args.country, 'country', 100);
    const minScore = parseOptionalScore(args.minScore, 'minScore');
    const limit = parseOptionalInt(args.limit, 'limit', { min: 1, max: 20, defaultValue: 10 });

    const result = await listCompanies(actor, {
      page: 1,
      limit,
      sort: 'intent_desc',
      industry,
      country,
      minIntent: minScore,
    });

    const companies = (result.data?.companies || []).map((c) => ({
      id: String(c.id || c._id),
      name: c.name,
      domain: c.domain || null,
      industry: c.industry,
      country: c.country,
      companySize: c.companySize,
      status: c.status,
      intentScore: c.intentScore ?? 0,
      intentLevel: c.intentLevel || 'low',
      lastActivityAt: c.lastActivityAt || null,
      ownerName: c.ownerUser?.name || null,
    }));

    const citations = companies.map((c) => ({
      type: 'company',
      id: c.id,
      label: c.name,
      sublabel: `${c.industry} · Intent ${c.intentScore}/100 (${c.intentLevel})`,
      link: `/companies/${c.id}`,
    }));

    return {
      data: { companies, totalMatched: result.meta?.total ?? companies.length },
      citations,
    };
  },

  async getCompanyActivity(rawArgs, actor) {
    assertToolPermission(actor, PERMISSIONS.ACTIVITIES_READ, 'getCompanyActivity');
    if (!isPlainObject(rawArgs)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool arguments must be an object.');
    }
    assertAllowedKeys(rawArgs, new Set(['companyId', 'limit']), 'getCompanyActivity');

    const companyId = assertValidObjectId(rawArgs.companyId, 'companyId');
    const limit = parseOptionalInt(rawArgs.limit, 'limit', { min: 1, max: 25, defaultValue: 10 });

    const result = await listCompanyActivities(actor, companyId, { page: 1, limit });
    const activities = (result.data?.activities || []).map((a) => ({
      id: String(a._id || a.id),
      companyId: String(a.company),
      eventType: a.eventType,
      pointsAwarded: a.pointsAwarded ?? 0,
      occurredAt: a.occurredAt,
      metadata: sanitizeActivityMetadata(a.metadata),
    }));

    const citations = activities.map((a) => ({
      type: 'activity',
      id: a.id,
      label: `${a.eventType} (+${a.pointsAwarded} pts)`,
      sublabel: a.occurredAt ? new Date(a.occurredAt).toISOString() : undefined,
      link: `/companies/${a.companyId}`,
    }));

    return {
      data: { companyId, activities, total: result.meta?.total ?? activities.length },
      citations,
    };
  },

  async getCompanyDetails(rawArgs, actor) {
    assertToolPermission(actor, PERMISSIONS.COMPANIES_READ, 'getCompanyDetails');
    if (!isPlainObject(rawArgs)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool arguments must be an object.');
    }
    assertAllowedKeys(rawArgs, new Set(['companyId']), 'getCompanyDetails');

    const companyId = assertValidObjectId(rawArgs.companyId, 'companyId');
    const c = await getCompanyById(actor, companyId);

    const company = {
      id: String(c.id || c._id),
      name: c.name,
      domain: c.domain || null,
      industry: c.industry,
      country: c.country,
      companySize: c.companySize,
      status: c.status,
      intentScore: c.intentScore ?? 0,
      intentLevel: c.intentLevel || 'low',
      lastActivityAt: c.lastActivityAt || null,
      website: c.website || null,
      ownerName: c.ownerUser?.name || null,
    };

    return {
      data: { company },
      citations: [
        {
          type: 'company',
          id: company.id,
          label: company.name,
          sublabel: `${company.industry} · Intent ${company.intentScore}/100 (${company.intentLevel})`,
          link: `/companies/${company.id}`,
        },
      ],
    };
  },

  async getAssignedLeads(rawArgs, actor) {
    assertToolPermission(actor, PERMISSIONS.LEADS_READ, 'getAssignedLeads');
    const args = rawArgs === undefined ? {} : rawArgs;
    if (!isPlainObject(args)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool arguments must be an object.');
    }
    assertAllowedKeys(args, new Set(['status', 'limit']), 'getAssignedLeads');

    let status;
    if (args.status !== undefined) {
      if (typeof args.status !== 'string' || !VALID_LEAD_STATUS_SET.has(args.status.trim())) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `Tool argument "status" must be one of: ${VALID_LEAD_STATUSES.join(', ')}.`
        );
      }
      status = args.status.trim();
    }

    const limit = parseOptionalInt(args.limit, 'limit', { min: 1, max: 20, defaultValue: 10 });

    const result = await listLeads(actor, {
      page: 1,
      limit,
      status,
      sort: 'updated_desc',
    });

    const leads = (result.data?.leads || []).map((l) => ({
      id: String(l.id || l._id),
      title: l.title,
      status: l.status,
      source: l.source,
      estimatedValue: l.estimatedValue ?? 0,
      isVerifiedCompany: Boolean(l.isVerifiedCompany),
      companyId: l.company ? String(l.company) : null,
      companyName: l.companySummary?.name || l.enquiryCompanyName || null,
      campaignName: l.campaignSummary?.name || null,
      assignedToName: l.assignedToSummary?.name || null,
      updatedAt: l.updatedAt || null,
    }));

    const citations = leads.map((l) => ({
      type: 'lead',
      id: l.id,
      label: l.title,
      sublabel: `${l.status}${l.companyName ? ` · ${l.companyName}` : ''}`,
      link: `/leads/${l.id}`,
    }));

    return {
      data: {
        leads,
        stageCounts: result.data?.stageCounts || {},
        totalMatched: result.meta?.total ?? leads.length,
      },
      citations,
    };
  },

  async getUpcomingTasks(rawArgs, actor) {
    assertToolPermission(actor, PERMISSIONS.TASKS_READ, 'getUpcomingTasks');
    const args = rawArgs === undefined ? {} : rawArgs;
    if (!isPlainObject(args)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Tool arguments must be an object.');
    }
    assertAllowedKeys(args, new Set(['daysAhead', 'limit']), 'getUpcomingTasks');

    const daysAhead = parseOptionalInt(args.daysAhead, 'daysAhead', {
      min: 1,
      max: 90,
      defaultValue: 7,
    });
    const limit = parseOptionalInt(args.limit, 'limit', { min: 1, max: 20, defaultValue: 10 });

    const result = await listTasks(actor, {
      page: 1,
      limit: 50,
      sort: 'dueDate',
    });

    const cutoffMs = Date.now() + daysAhead * 24 * 60 * 60 * 1000;
    const filtered = (result.data?.tasks || [])
      .filter((t) => {
        if (t.status === TASK_STATUSES.COMPLETED) return false;
        const dueMs = new Date(t.dueDate).getTime();
        return Number.isFinite(dueMs) && dueMs <= cutoffMs;
      })
      .slice(0, limit);

    const tasks = filtered.map((t) => ({
      id: String(t.id || t._id),
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      isOverdue: Boolean(t.isOverdue),
      isDueSoon: Boolean(t.isDueSoon),
      companyId: t.company ? String(t.company) : null,
      companyName: t.companySummary?.name || null,
      leadId: t.lead ? String(t.lead) : null,
      leadTitle: t.leadSummary?.title || null,
      assignedToName: t.assignedToSummary?.name || null,
    }));

    const citations = tasks.map((t) => ({
      type: 'task',
      id: t.id,
      label: t.title,
      sublabel: `${t.priority} · ${t.isOverdue ? 'Overdue' : t.isDueSoon ? 'Due Soon' : 'Upcoming'}`,
      link: '/tasks',
    }));

    return {
      data: { tasks, daysAhead, totalReturned: tasks.length },
      citations,
    };
  },
};

/**
 * Validates and executes an approved read-only AI tool under the caller's RBAC & ownership context.
 * Rejects arbitrary tool names, malformed arguments, and unauthorized access.
 *
 * @param {string} toolName
 * @param {unknown} rawArgs
 * @param {{ id: string, role: string, isActive: boolean }} actor
 */
export async function executeAiTool(toolName, rawArgs, actor) {
  if (typeof toolName !== 'string' || !Object.prototype.hasOwnProperty.call(TOOL_HANDLERS, toolName)) {
    throw new AppError(400, 'INVALID_TOOL', `Tool "${String(toolName)}" is not an approved tool.`);
  }

  return TOOL_HANDLERS[toolName](rawArgs, actor);
}
