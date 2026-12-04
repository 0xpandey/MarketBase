import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { runInTransaction } from '../../shared/transaction.js';
import {
  assertLeadAccess,
  assertNoOwnershipEscalation,
  buildLeadScopeFilter,
} from '../auth/authorization.policy.js';
import {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
} from '../notifications/notification.model.js';
import { createAndDeliverNotification } from '../notifications/notifications.service.js';
import { USER_ROLES, User } from '../users/user.model.js';
import {
  ALLOWED_LEAD_TRANSITIONS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  Lead,
  VALID_LEAD_STATUSES,
} from './lead.model.js';
import { ALLOWED_LEAD_SORT_FIELDS } from './leads.validation.js';

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findValidCompany(companyId) {
  const company = await mongoose.connection
    .collection('companies')
    .findOne({ _id: toObjectId(companyId) });

  if (!company || company.isArchived === true) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Company not found.');
  }

  return company;
}

async function findValidContactForCompany(contactId, companyId) {
  const contact = await mongoose.connection
    .collection('contacts')
    .findOne({ _id: toObjectId(contactId) });

  if (!contact || contact.isArchived === true) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Contact not found.');
  }

  if (String(contact.company) !== String(companyId)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Contact does not belong to the specified company.',
      [{ field: 'contact', message: 'Contact does not belong to the specified company.' }]
    );
  }

  return contact;
}

async function findValidCampaign(campaignId) {
  const campaign = await mongoose.connection
    .collection('campaigns')
    .findOne({ _id: toObjectId(campaignId) });

  if (!campaign || campaign.status === 'archived') {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign not found.');
  }

  return campaign;
}

async function findActiveAssignee(userId) {
  const user = await User.findById(userId).select('_id name email role isActive').lean();

  if (!user || user.isActive !== true) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Assigned user must be an active user.', [
      { field: 'assignedTo', message: 'Assigned user must be an active user.' },
    ]);
  }

  return user;
}

/**
 * Batch-enriches lead documents with summary metadata for assignedTo, company, contact, and campaign
 * without requiring cross-module Mongoose model imports.
 */
async function enrichLeads(leadDocs) {
  if (!Array.isArray(leadDocs) || leadDocs.length === 0) {
    return [];
  }

  const plainLeads = leadDocs.map((doc) =>
    typeof doc.toObject === 'function' ? doc.toObject() : { ...doc }
  );

  const assigneeIds = new Set();
  const companyIds = new Set();
  const contactIds = new Set();
  const campaignIds = new Set();

  for (const lead of plainLeads) {
    if (lead.assignedTo) assigneeIds.add(String(lead.assignedTo));
    if (lead.company) companyIds.add(String(lead.company));
    if (lead.contact) contactIds.add(String(lead.contact));
    if (lead.campaign) campaignIds.add(String(lead.campaign));
  }

  const [users, companies, contacts, campaigns] = await Promise.all([
    assigneeIds.size > 0
      ? User.find({ _id: { $in: [...assigneeIds].map(toObjectId) } })
          .select('_id name email role')
          .lean()
      : [],
    companyIds.size > 0
      ? mongoose.connection
          .collection('companies')
          .find(
            { _id: { $in: [...companyIds].map(toObjectId) } },
            { projection: { name: 1, domain: 1, intentScore: 1, intentLevel: 1 } }
          )
          .toArray()
      : [],
    contactIds.size > 0
      ? mongoose.connection
          .collection('contacts')
          .find(
            { _id: { $in: [...contactIds].map(toObjectId) } },
            { projection: { firstName: 1, lastName: 1, email: 1, jobTitle: 1 } }
          )
          .toArray()
      : [],
    campaignIds.size > 0
      ? mongoose.connection
          .collection('campaigns')
          .find(
            { _id: { $in: [...campaignIds].map(toObjectId) } },
            { projection: { name: 1, channel: 1, status: 1 } }
          )
          .toArray()
      : [],
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const companyMap = new Map(companies.map((c) => [String(c._id), c]));
  const contactMap = new Map(contacts.map((c) => [String(c._id), c]));
  const campaignMap = new Map(campaigns.map((c) => [String(c._id), c]));

  return plainLeads.map((lead) => ({
    ...lead,
    id: String(lead._id),
    assignedToUser: lead.assignedTo ? userMap.get(String(lead.assignedTo)) || null : null,
    companySummary: lead.company ? companyMap.get(String(lead.company)) || null : null,
    contactSummary: lead.contact ? contactMap.get(String(lead.contact)) || null : null,
    campaignSummary: lead.campaign ? campaignMap.get(String(lead.campaign)) || null : null,
  }));
}

async function enrichSingleLead(leadDoc) {
  const [enriched] = await enrichLeads([leadDoc]);
  return enriched;
}

/**
 * Lists leads with RBAC scoping, filtering, search, sorting, pagination, and stage counts.
 */
export async function listLeads(actor, query) {
  const scopeFilter = buildLeadScopeFilter(actor);
  const canViewArchived =
    actor.role === USER_ROLES.ADMIN || actor.role === USER_ROLES.SALES_MANAGER;

  const baseFilter = { ...scopeFilter };
  if (!(canViewArchived && query.includeArchived)) {
    baseFilter.isArchived = false;
  }

  const filter = { ...baseFilter };

  if (query.status) {
    filter.status = query.status;
  }
  if (query.source) {
    filter.source = query.source;
  }
  if (query.assignedTo) {
    if (actor.role === USER_ROLES.SALES_REP && String(query.assignedTo) !== String(actor.id)) {
      filter.assignedTo = toObjectId(query.assignedTo);
      // Force empty match while keeping query structure clean
      filter._id = { $exists: false };
    } else {
      filter.assignedTo = toObjectId(query.assignedTo);
    }
  }
  if (query.company) {
    filter.company = toObjectId(query.company);
  }
  if (query.campaign) {
    filter.campaign = toObjectId(query.campaign);
  }
  if (query.unverifiedOnly === true) {
    filter.isVerifiedCompany = false;
  } else if (query.unverifiedOnly === false) {
    filter.isVerifiedCompany = true;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: regex }, { enquiryCompanyName: regex }];
  }

  const sortSpec = ALLOWED_LEAD_SORT_FIELDS[query.sort] || { updatedAt: -1 };
  const skip = (query.page - 1) * query.limit;

  const [leadDocs, total, stageAgg] = await Promise.all([
    Lead.find(filter).sort(sortSpec).skip(skip).limit(query.limit),
    Lead.countDocuments(filter),
    Lead.aggregate([
      { $match: baseFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const stageCounts = VALID_LEAD_STATUSES.reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {});
  for (const row of stageAgg) {
    if (Object.prototype.hasOwnProperty.call(stageCounts, row._id)) {
      stageCounts[row._id] = row.count;
    }
  }

  const leads = await enrichLeads(leadDocs);
  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: {
      leads,
      stageCounts,
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves a single lead by ID with RBAC & ownership enforcement.
 */
export async function getLeadById(actor, leadId) {
  const lead = await Lead.findById(leadId);
  assertLeadAccess(actor, lead, { action: 'read', notFoundOnDeny: true });
  return enrichSingleLead(lead);
}

/**
 * Creates a new CRM lead with role-specific ownership & relationship validation.
 */
export async function createLead(actor, payload) {
  const company = await findValidCompany(payload.company);

  let assignedToId = payload.assignedTo;
  let source = payload.source;

  if (actor.role === USER_ROLES.SALES_REP) {
    assertNoOwnershipEscalation(actor, payload);
    if (String(company.owner) !== String(actor.id)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Sales Representatives can only create leads for companies they own.'
      );
    }
    assignedToId = assignedToId || String(actor.id);
    source = source || (payload.campaign ? LEAD_SOURCES.CAMPAIGN : LEAD_SOURCES.MANUAL);
  } else if (actor.role === USER_ROLES.MARKETING_MANAGER) {
    if (!payload.campaign) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Marketing Managers must associate new leads with a campaign.',
        [{ field: 'campaign', message: 'campaign is required for Marketing Manager lead creation.' }]
      );
    }
    if (source && source !== LEAD_SOURCES.CAMPAIGN) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Marketing Managers can only create campaign-attributed leads.'
      );
    }
    source = LEAD_SOURCES.CAMPAIGN;
    assignedToId = assignedToId || (company.owner ? String(company.owner) : null);
    if (!assignedToId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'assignedTo is required.', [
        { field: 'assignedTo', message: 'assignedTo is required when company has no owner.' },
      ]);
    }
  } else {
    assignedToId = assignedToId || String(actor.id);
    source = source || (payload.campaign ? LEAD_SOURCES.CAMPAIGN : LEAD_SOURCES.MANUAL);
  }

  await findActiveAssignee(assignedToId);

  if (payload.contact) {
    await findValidContactForCompany(payload.contact, payload.company);
  }

  if (payload.campaign) {
    await findValidCampaign(payload.campaign);
  }

  const lead = await Lead.create({
    title: payload.title,
    company: payload.company,
    isVerifiedCompany: true,
    enquiryCompanyName: null,
    contact: payload.contact ?? null,
    assignedTo: assignedToId,
    source,
    campaign: payload.campaign ?? null,
    status: LEAD_STATUSES.NEW,
    estimatedValue: payload.estimatedValue ?? 0,
    notes: payload.notes ?? '',
  });

  if (String(lead.assignedTo) !== String(actor.id)) {
    try {
      await createAndDeliverNotification({
        recipient: lead.assignedTo,
        type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
        title: `New lead assigned: ${lead.title}`,
        message: `${actor.name || 'A team member'} assigned lead "${lead.title}" to you.`,
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: lead._id,
      });
    } catch {
      // Notification delivery failure must not roll back committed lead creation.
    }
  }

  return enrichSingleLead(lead);
}

/**
 * Updates permitted fields on an existing lead. Stage changes are rejected here
 * and must go through `transitionLeadStatus`.
 */
export async function updateLead(actor, leadId, payload) {
  const lead = await Lead.findById(leadId);
  assertLeadAccess(actor, lead, { action: 'update', notFoundOnDeny: true });

  if (lead.isArchived) {
    throw new AppError(422, 'LEAD_ARCHIVED', 'Archived leads cannot be modified.');
  }

  const previousAssignedTo = String(lead.assignedTo);

  if (payload.assignedTo !== undefined && String(payload.assignedTo) !== String(lead.assignedTo)) {
    assertLeadAccess(actor, lead, { action: 'reassign' });
    await findActiveAssignee(payload.assignedTo);
    lead.assignedTo = payload.assignedTo;
  }

  const nextCompanyId =
    payload.company !== undefined
      ? payload.company
      : lead.company
        ? String(lead.company)
        : null;

  if (payload.company !== undefined) {
    const company = await findValidCompany(payload.company);
    if (actor.role === USER_ROLES.SALES_REP && String(company.owner) !== String(actor.id)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Sales Representatives can only link leads to companies they own.'
      );
    }
    lead.company = payload.company;
    lead.isVerifiedCompany = true;

    if (payload.contact === undefined && lead.contact) {
      await findValidContactForCompany(String(lead.contact), payload.company);
    }
  }

  if (payload.contact !== undefined) {
    if (payload.contact === null) {
      lead.contact = null;
    } else {
      if (!nextCompanyId) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'A verified company must be linked before assigning a contact.',
          [{ field: 'contact', message: 'Link a verified company before assigning a contact.' }]
        );
      }
      await findValidContactForCompany(payload.contact, nextCompanyId);
      lead.contact = payload.contact;
    }
  }

  if (payload.campaign !== undefined) {
    if (payload.campaign === null) {
      lead.campaign = null;
      lead.campaignAttributedBy = null;
      lead.campaignAttributedAt = null;
    } else {
      await findValidCampaign(payload.campaign);
      lead.campaign = payload.campaign;
      lead.campaignAttributedBy = toObjectId(actor.id);
      lead.campaignAttributedAt = new Date();
    }
  }

  if (payload.title !== undefined) {
    lead.title = payload.title;
  }
  if (payload.source !== undefined) {
    lead.source = payload.source;
  }
  if (payload.estimatedValue !== undefined) {
    lead.estimatedValue = payload.estimatedValue;
  }
  if (payload.notes !== undefined) {
    lead.notes = payload.notes;
  }

  await lead.save();

  if (
    String(lead.assignedTo) !== previousAssignedTo &&
    String(lead.assignedTo) !== String(actor.id)
  ) {
    try {
      await createAndDeliverNotification({
        recipient: lead.assignedTo,
        type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
        title: `Lead assigned: ${lead.title}`,
        message: `${actor.name || 'A manager'} reassigned lead "${lead.title}" to you.`,
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: lead._id,
      });
    } catch {
      // Notification delivery failure must not roll back committed lead update.
    }
  }

  return enrichSingleLead(lead);
}

/**
 * Transitions a lead through the canonical 7-stage pipeline with backend-authoritative validation.
 */
export async function transitionLeadStatus(actor, leadId, { status, lostReason }) {
  const existing = await Lead.findById(leadId);
  assertLeadAccess(actor, existing, { action: 'update_status', notFoundOnDeny: true });

  if (existing.isArchived) {
    throw new AppError(422, 'LEAD_ARCHIVED', 'Cannot transition an archived lead.');
  }

  const allowedNext = ALLOWED_LEAD_TRANSITIONS[existing.status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      422,
      'INVALID_STAGE_TRANSITION',
      `Cannot transition lead from "${existing.status}" to "${status}".`,
      [
        {
          field: 'status',
          message:
            allowedNext.length > 0
              ? `Allowed next stages from "${existing.status}": ${allowedNext.join(', ')}.`
              : `Lead is in terminal stage "${existing.status}" and cannot transition further.`,
        },
      ]
    );
  }

  const previousStatus = existing.status;
  const updatedLead = await runInTransaction(async (session) => {
    const lead = await Lead.findById(leadId).session(session);
    if (!lead) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Lead not found.');
    }

    lead.status = status;
    if (status === LEAD_STATUSES.LOST) {
      lead.lostReason = lostReason;
      lead.convertedAt = null;
    } else if (status === LEAD_STATUSES.CONVERTED) {
      lead.convertedAt = new Date();
      lead.lostReason = null;
    } else {
      lead.lostReason = null;
      lead.convertedAt = null;
    }

    await lead.save({ session });

    if (status === LEAD_STATUSES.CONVERTED && lead.campaign && lead.company) {
      await mongoose.connection.collection('campaignaccounts').updateOne(
        {
          campaign: lead.campaign,
          company: lead.company,
          enrollmentStatus: { $ne: 'excluded' },
        },
        {
          $set: {
            enrollmentStatus: 'converted',
            updatedAt: new Date(),
          },
        },
        { session }
      );
    }

    return lead;
  });

  if (String(updatedLead.assignedTo) !== String(actor.id)) {
    try {
      await createAndDeliverNotification({
        recipient: updatedLead.assignedTo,
        type: NOTIFICATION_TYPES.LEAD_STATUS_CHANGED,
        title: `Lead status updated: ${updatedLead.title}`,
        message: `Lead "${updatedLead.title}" moved from ${previousStatus} to ${updatedLead.status}.`,
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: updatedLead._id,
      });
    } catch {
      // Post-commit notification failure must not affect the committed status transition.
    }
  }

  return enrichSingleLead(updatedLead);
}

/**
 * Archives a lead (Admin and Sales Manager only).
 */
export async function archiveLead(actor, leadId) {
  const lead = await Lead.findById(leadId);
  assertLeadAccess(actor, lead, { action: 'archive', notFoundOnDeny: true });

  if (!lead.isArchived) {
    lead.isArchived = true;
    lead.archivedAt = new Date();
    await lead.save();
  }

  return enrichSingleLead(lead);
}

/**
 * Links and verifies an existing valid company (and optional contact) onto a lead
 * atomically, preserving original enquiry metadata and clearing incompatible contacts.
 */
export async function linkLeadCompany(actor, leadId, { company: companyId, contact: contactId }) {
  const existing = await Lead.findById(leadId);
  assertLeadAccess(actor, existing, { action: 'update', notFoundOnDeny: true });

  if (existing.isArchived) {
    throw new AppError(422, 'LEAD_ARCHIVED', 'Archived leads cannot be modified.');
  }

  const company = await findValidCompany(companyId);

  if (actor.role === USER_ROLES.SALES_REP && String(company.owner) !== String(actor.id)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Sales Representatives can only link leads to companies they own.'
    );
  }

  let nextContactId = existing.contact ? String(existing.contact) : null;

  if (contactId === null) {
    nextContactId = null;
  } else if (contactId !== undefined) {
    await findValidContactForCompany(contactId, companyId);
    nextContactId = contactId;
  } else if (nextContactId) {
    const existingContact = await mongoose.connection
      .collection('contacts')
      .findOne({ _id: toObjectId(nextContactId) });
    if (
      !existingContact ||
      existingContact.isArchived === true ||
      String(existingContact.company) !== String(companyId)
    ) {
      nextContactId = null;
    }
  }

  const previousStatus = existing.status;
  const updatedLead = await runInTransaction(async (session) => {
    const lead = await Lead.findById(leadId).session(session);
    if (!lead) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Lead not found.');
    }

    lead.company = company._id;
    lead.isVerifiedCompany = true;
    lead.contact = nextContactId ? toObjectId(nextContactId) : null;

    await lead.save({ session });
    return lead;
  });

  if (String(updatedLead.assignedTo) !== String(actor.id)) {
    try {
      await createAndDeliverNotification({
        recipient: updatedLead.assignedTo,
        type: NOTIFICATION_TYPES.LEAD_STATUS_CHANGED,
        title: `Lead status updated: ${updatedLead.title}`,
        message: `Lead "${updatedLead.title}" moved from ${previousStatus} to ${updatedLead.status}.`,
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: updatedLead._id,
      });
    } catch {
      // Post-commit notification failure must not affect the committed status transition.
    }
  }

  return enrichSingleLead(updatedLead);
}

/**
 * Manually attributes or unattributes an eligible Lead or ERP enquiry to a Campaign
 * (P6 Option A + Option B: strictly preserves original `source` and `isVerifiedCompany`).
 */
export async function attributeLeadCampaign(actor, leadId, { campaign: campaignId }) {
  const existing = await Lead.findById(leadId);
  assertLeadAccess(actor, existing, { action: 'attribute', notFoundOnDeny: true });

  if (existing.isArchived) {
    throw new AppError(422, 'LEAD_ARCHIVED', 'Archived leads cannot be attributed to a campaign.');
  }

  let targetCampaign = null;
  if (campaignId !== null) {
    targetCampaign = await mongoose.connection
      .collection('campaigns')
      .findOne({ _id: toObjectId(campaignId) });

    if (!targetCampaign) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign not found.');
    }
    if (targetCampaign.status === 'archived') {
      throw new AppError(
        422,
        'CAMPAIGN_ARCHIVED',
        'Cannot attribute leads to an archived campaign.'
      );
    }
  }

  const previousStatus = existing.status;
  const updatedLead = await runInTransaction(async (session) => {
    const lead = await Lead.findById(leadId).session(session);
    if (!lead) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Lead not found.');
    }

    if (targetCampaign) {
      lead.campaign = targetCampaign._id;
      lead.campaignAttributedBy = toObjectId(actor.id);
      lead.campaignAttributedAt = new Date();
    } else {
      lead.campaign = null;
      lead.campaignAttributedBy = null;
      lead.campaignAttributedAt = null;
    }

    await lead.save({ session });

    if (lead.status === LEAD_STATUSES.CONVERTED && lead.campaign && lead.company) {
      await mongoose.connection.collection('campaignaccounts').updateOne(
        {
          campaign: lead.campaign,
          company: lead.company,
          enrollmentStatus: { $ne: 'excluded' },
        },
        {
          $set: {
            enrollmentStatus: 'converted',
            updatedAt: new Date(),
          },
        },
        { session }
      );
    }

    return lead;
  });

  if (String(updatedLead.assignedTo) !== String(actor.id)) {
    try {
      await createAndDeliverNotification({
        recipient: updatedLead.assignedTo,
        type: NOTIFICATION_TYPES.LEAD_STATUS_CHANGED,
        title: `Lead status updated: ${updatedLead.title}`,
        message: `Lead "${updatedLead.title}" moved from ${previousStatus} to ${updatedLead.status}.`,
        entityType: NOTIFICATION_ENTITY_TYPES.LEAD,
        entityId: updatedLead._id,
      });
    } catch {
      // Post-commit notification failure must not affect the committed status transition.
    }
  }

  return enrichSingleLead(updatedLead);
}
