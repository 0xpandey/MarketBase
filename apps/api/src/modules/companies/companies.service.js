import { AppError } from '../../shared/AppError.js';
import {
  assertCompanyAccess,
  assertNoOwnershipEscalation,
  buildCompanyScopeFilter,
} from '../auth/authorization.policy.js';
import { USER_ROLES, User } from '../users/user.model.js';
import { Company } from './company.model.js';
import { ALLOWED_COMPANY_SORT_FIELDS } from './companies.validation.js';

const PERMITTED_OWNER_ROLES = new Set([
  USER_ROLES.ADMIN,
  USER_ROLES.SALES_MANAGER,
  USER_ROLES.SALES_REP,
]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findValidOwner(userId) {
  const user = await User.findById(userId).select('_id name email role isActive').lean();

  if (!user || user.isActive !== true || !PERMITTED_OWNER_ROLES.has(user.role)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Company owner must be an active Admin, Sales Manager, or Sales Representative.',
      [
        {
          field: 'owner',
          message:
            'Company owner must be an active Admin, Sales Manager, or Sales Representative.',
        },
      ]
    );
  }

  return user;
}

async function enrichCompanies(companyDocs) {
  if (!Array.isArray(companyDocs) || companyDocs.length === 0) {
    return [];
  }

  const plainCompanies = companyDocs.map((doc) =>
    typeof doc.toObject === 'function' ? doc.toObject() : { ...doc }
  );

  const ownerIds = new Set();
  for (const company of plainCompanies) {
    if (company.owner) {
      ownerIds.add(String(company.owner));
    }
  }

  const owners =
    ownerIds.size > 0
      ? await User.find({ _id: { $in: [...ownerIds] } })
          .select('_id name email role')
          .lean()
      : [];

  const ownerMap = new Map(owners.map((u) => [String(u._id), u]));

  return plainCompanies.map((company) => ({
    ...company,
    id: String(company._id),
    ownerUser: company.owner ? ownerMap.get(String(company.owner)) || null : null,
  }));
}

async function enrichSingleCompany(companyDoc) {
  const [enriched] = await enrichCompanies([companyDoc]);
  return enriched;
}

/**
 * Lists companies with RBAC scoping, filtering, search, sorting, and pagination.
 */
export async function listCompanies(actor, query) {
  const scopeFilter = buildCompanyScopeFilter(actor);
  const canViewArchived =
    actor.role === USER_ROLES.ADMIN || actor.role === USER_ROLES.SALES_MANAGER;

  const filter = { ...scopeFilter };

  if (!(canViewArchived && query.includeArchived)) {
    filter.isArchived = false;
  }

  if (query.industry) {
    filter.industry = new RegExp(`^${escapeRegex(query.industry)}$`, 'i');
  }

  if (query.country) {
    filter.country = new RegExp(`^${escapeRegex(query.country)}$`, 'i');
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.companySize) {
    filter.companySize = query.companySize;
  }

  if (query.minIntent !== undefined) {
    filter.intentScore = { $gte: query.minIntent };
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: regex }, { domain: regex }];
  }

  const sortSpec = ALLOWED_COMPANY_SORT_FIELDS[query.sort] || { intentScore: -1, _id: -1 };
  const skip = (query.page - 1) * query.limit;

  const [companyDocs, total] = await Promise.all([
    Company.find(filter).sort(sortSpec).skip(skip).limit(query.limit),
    Company.countDocuments(filter),
  ]);

  const companies = await enrichCompanies(companyDocs);
  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: { companies },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves a single company by ID with RBAC & ownership enforcement.
 */
export async function getCompanyById(actor, companyId) {
  const company = await Company.findById(companyId);
  assertCompanyAccess(actor, company, { action: 'read', notFoundOnDeny: true });
  return enrichSingleCompany(company);
}

/**
 * Creates a new company with role-specific owner assignment.
 */
export async function createCompany(actor, payload) {
  let ownerId = payload.owner;

  if (actor.role === USER_ROLES.SALES_REP) {
    assertNoOwnershipEscalation(actor, payload);
    ownerId = String(actor.id);
  } else if (actor.role === USER_ROLES.MARKETING_MANAGER) {
    throw new AppError(403, 'FORBIDDEN', 'Marketing Managers have read-only access to companies.');
  } else {
    ownerId = ownerId || String(actor.id);
  }

  await findValidOwner(ownerId);

  const docData = {
    name: payload.name,
    industry: payload.industry,
    country: payload.country,
    companySize: payload.companySize,
    status: payload.status || 'prospect',
    owner: ownerId,
  };

  if (payload.website !== undefined) docData.website = payload.website;
  if (payload.domain !== undefined) docData.domain = payload.domain;
  if (payload.location !== undefined) docData.location = payload.location;
  if (payload.city !== undefined) docData.city = payload.city;
  if (payload.employeeCount !== undefined) docData.employeeCount = payload.employeeCount;
  if (payload.annualRevenue !== undefined) docData.annualRevenue = payload.annualRevenue;

  const company = await Company.create(docData);
  return enrichSingleCompany(company);
}

/**
 * Updates permitted fields on an existing company.
 */
export async function updateCompany(actor, companyId, payload) {
  const company = await Company.findById(companyId);
  assertCompanyAccess(actor, company, { action: 'update', notFoundOnDeny: true });

  if (company.isArchived) {
    throw new AppError(422, 'COMPANY_ARCHIVED', 'Archived companies cannot be modified.');
  }

  if (payload.owner !== undefined && String(payload.owner) !== String(company.owner)) {
    assertCompanyAccess(actor, company, { action: 'reassign_owner' });
    await findValidOwner(payload.owner);
    company.owner = payload.owner;
  }

  const mutableFields = [
    'name',
    'industry',
    'country',
    'companySize',
    'status',
    'website',
    'domain',
    'location',
    'city',
    'employeeCount',
    'annualRevenue',
  ];

  for (const field of mutableFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      company[field] = payload[field];
    }
  }

  await company.save();
  return enrichSingleCompany(company);
}

/**
 * Soft-archives a company (Admin and Sales Manager only).
 * Preserves all historical Contacts, Leads, and future records.
 */
export async function archiveCompany(actor, companyId) {
  const company = await Company.findById(companyId);
  assertCompanyAccess(actor, company, { action: 'archive', notFoundOnDeny: true });

  if (!company.isArchived) {
    company.isArchived = true;
    company.archivedAt = new Date();
    await company.save();
  }

  return enrichSingleCompany(company);
}
