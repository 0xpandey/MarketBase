import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { runInTransaction } from '../../shared/transaction.js';
import {
  assertCampaignAccess,
  buildCompanyScopeFilter,
} from '../auth/authorization.policy.js';
import { VALID_LEAD_STATUSES } from '../leads/lead.model.js';
import { User } from '../users/user.model.js';
import {
  ALLOWED_CAMPAIGN_TRANSITIONS,
  CAMPAIGN_STATUSES,
  Campaign,
} from './campaign.model.js';
import { CampaignAccount, ENROLLMENT_STATUSES } from './campaignAccount.model.js';
import { ALLOWED_CAMPAIGN_SORT_FIELDS } from './campaigns.validation.js';

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function roundPercent(numerator, denominator) {
  if (!denominator || denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 1000) / 10;
}

async function enrichCampaigns(campaignDocs, statsMap = new Map()) {
  if (!Array.isArray(campaignDocs) || campaignDocs.length === 0) {
    return [];
  }

  const plainCampaigns = campaignDocs.map((doc) =>
    typeof doc.toObject === 'function' ? doc.toObject() : { ...doc }
  );

  const creatorIds = [
    ...new Set(
      plainCampaigns
        .map((c) => (c.createdBy ? String(c.createdBy) : null))
        .filter(Boolean)
    ),
  ];

  const creators =
    creatorIds.length > 0
      ? await User.find({ _id: { $in: creatorIds.map(toObjectId) } })
          .select('_id name email role')
          .lean()
      : [];

  const creatorMap = new Map(creators.map((u) => [String(u._id), u]));

  return plainCampaigns.map((campaign) => {
    const id = String(campaign._id);
    const stats = statsMap.get(id) || {
      targetCompanies: 0,
      attributedLeads: 0,
      convertedLeads: 0,
    };

    return {
      ...campaign,
      id,
      createdByUser: campaign.createdBy ? creatorMap.get(String(campaign.createdBy)) || null : null,
      summaryStats: stats,
    };
  });
}

async function enrichSingleCampaign(campaignDoc) {
  const [enriched] = await enrichCampaigns([campaignDoc]);
  return enriched;
}

/**
 * Computes campaign performance metrics strictly from persisted MongoDB records.
 */
export async function computeCampaignMetrics(campaignDoc) {
  const campaignOid = toObjectId(String(campaignDoc._id));

  const [accountGroups, leadStatusAgg, leadStatsAgg] = await Promise.all([
    CampaignAccount.aggregate([
      { $match: { campaign: campaignOid } },
      {
        $group: {
          _id: '$enrollmentStatus',
          companyIds: { $addToSet: '$company' },
        },
      },
    ]),
    mongoose.connection
      .collection('leads')
      .aggregate([
        { $match: { campaign: campaignOid, isArchived: false } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .toArray(),
    mongoose.connection
      .collection('leads')
      .aggregate([
        { $match: { campaign: campaignOid, isArchived: false } },
        {
          $group: {
            _id: null,
            attributedLeads: { $sum: 1 },
            attributedEnquiries: {
              $sum: { $cond: [{ $eq: ['$source', 'erp_enquiry'] }, 1, 0] },
            },
            convertedLeads: {
              $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
            },
            attributedPipelineValue: {
              $sum: {
                $cond: [{ $ne: ['$status', 'lost'] }, { $ifNull: ['$estimatedValue', 0] }, 0],
              },
            },
            convertedCompanyIds: {
              $addToSet: {
                $cond: [
                  { $and: [{ $eq: ['$status', 'converted'] }, { $ne: ['$company', null] }] },
                  '$company',
                  '$$REMOVE',
                ],
              },
            },
          },
        },
      ])
      .toArray(),
  ]);

  const targetedCompanyIdSet = new Set();
  let excludedCompanies = 0;

  for (const group of accountGroups) {
    if (group._id === ENROLLMENT_STATUSES.EXCLUDED) {
      excludedCompanies = group.companyIds.length;
    } else {
      for (const companyId of group.companyIds) {
        targetedCompanyIdSet.add(String(companyId));
      }
    }
  }

  const targetedCompanyOids = [...targetedCompanyIdSet].map(toObjectId);
  const targetCompanies = targetedCompanyOids.length;

  const leadStatusBreakdown = VALID_LEAD_STATUSES.reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {});

  for (const row of leadStatusAgg) {
    if (Object.prototype.hasOwnProperty.call(leadStatusBreakdown, row._id)) {
      leadStatusBreakdown[row._id] = row.count;
    }
  }

  const leadStats = leadStatsAgg[0] || {
    attributedLeads: 0,
    attributedEnquiries: 0,
    convertedLeads: 0,
    attributedPipelineValue: 0,
    convertedCompanyIds: [],
  };

  const convertedTargetedCompanyCount = (leadStats.convertedCompanyIds || []).filter((cid) =>
    targetedCompanyIdSet.has(String(cid))
  ).length;

  let targetContacts = 0;
  let relevantActivityCount = 0;

  if (targetedCompanyOids.length > 0) {
    const activityMatch = { company: { $in: targetedCompanyOids } };
    if (campaignDoc.startDate || campaignDoc.endDate) {
      activityMatch.occurredAt = {};
      if (campaignDoc.startDate) {
        activityMatch.occurredAt.$gte = new Date(campaignDoc.startDate);
      }
      if (campaignDoc.endDate) {
        activityMatch.occurredAt.$lte = new Date(campaignDoc.endDate);
      }
    }

    const [contactsCount, activitiesCount] = await Promise.all([
      mongoose.connection.collection('contacts').countDocuments({
        company: { $in: targetedCompanyOids },
        isArchived: false,
      }),
      mongoose.connection.collection('activities').countDocuments(activityMatch),
    ]);

    targetContacts = contactsCount;
    relevantActivityCount = activitiesCount;
  }

  return {
    targetCompanies,
    excludedCompanies,
    targetContacts,
    attributedLeads: leadStats.attributedLeads,
    attributedEnquiries: leadStats.attributedEnquiries,
    convertedLeads: leadStats.convertedLeads,
    relevantActivityCount,
    attributedPipelineValue: leadStats.attributedPipelineValue,
    accountConversionRate: roundPercent(convertedTargetedCompanyCount, targetCompanies),
    leadConversionRate: roundPercent(leadStats.convertedLeads, leadStats.attributedLeads),
    leadStatusBreakdown,
  };
}

/**
 * Creates a new campaign in draft status.
 */
export async function createCampaign(actor, payload) {
  assertCampaignAccess(actor, { _id: 'new' }, { action: 'manage' });

  const campaign = await Campaign.create({
    name: payload.name,
    description: payload.description ?? '',
    channel: payload.channel,
    status: CAMPAIGN_STATUSES.DRAFT,
    audienceCriteria: payload.audienceCriteria ?? {},
    targetLeadCount: payload.targetLeadCount ?? null,
    startDate: payload.startDate ?? null,
    endDate: payload.endDate ?? null,
    createdBy: actor.id,
  });

  return enrichSingleCampaign(campaign);
}

/**
 * Lists campaigns with filtering, search, sorting, pagination, and summary stats.
 */
export async function listCampaigns(actor, query) {
  assertCampaignAccess(actor, { _id: 'list' }, { action: 'read' });

  const filter = {};
  if (query.status) {
    filter.status = query.status;
  }
  if (query.channel) {
    filter.channel = query.channel;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.name = regex;
  }

  const sortSpec = ALLOWED_CAMPAIGN_SORT_FIELDS[query.sort] || { updatedAt: -1 };
  const skip = (query.page - 1) * query.limit;

  const [campaignDocs, total] = await Promise.all([
    Campaign.find(filter).sort(sortSpec).skip(skip).limit(query.limit),
    Campaign.countDocuments(filter),
  ]);

  const campaignOids = campaignDocs.map((c) => c._id);
  const statsMap = new Map();

  if (campaignOids.length > 0) {
    const [accountStats, leadStats] = await Promise.all([
      CampaignAccount.aggregate([
        {
          $match: {
            campaign: { $in: campaignOids },
            enrollmentStatus: { $ne: ENROLLMENT_STATUSES.EXCLUDED },
          },
        },
        { $group: { _id: '$campaign', count: { $sum: 1 } } },
      ]),
      mongoose.connection
        .collection('leads')
        .aggregate([
          { $match: { campaign: { $in: campaignOids }, isArchived: false } },
          {
            $group: {
              _id: '$campaign',
              attributedLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
    ]);

    for (const id of campaignOids.map(String)) {
      statsMap.set(id, { targetCompanies: 0, attributedLeads: 0, convertedLeads: 0 });
    }
    for (const row of accountStats) {
      const entry = statsMap.get(String(row._id));
      if (entry) entry.targetCompanies = row.count;
    }
    for (const row of leadStats) {
      const entry = statsMap.get(String(row._id));
      if (entry) {
        entry.attributedLeads = row.attributedLeads;
        entry.convertedLeads = row.convertedLeads;
      }
    }
  }

  const campaigns = await enrichCampaigns(campaignDocs, statsMap);
  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: { campaigns },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves a single campaign by ID along with computed performance metrics.
 */
export async function getCampaignById(actor, campaignId) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'read' });

  const [enriched, metrics] = await Promise.all([
    enrichSingleCampaign(campaign),
    computeCampaignMetrics(campaign),
  ]);

  return {
    campaign: enriched,
    metrics,
  };
}

/**
 * Retrieves computed performance metrics for a campaign.
 */
export async function getCampaignMetrics(actor, campaignId) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'read' });

  const metrics = await computeCampaignMetrics(campaign);
  return {
    campaignId: String(campaign._id),
    metrics,
  };
}

/**
 * Updates editable fields on a non-archived campaign.
 */
export async function updateCampaign(actor, campaignId, payload) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'manage' });

  if (campaign.status === CAMPAIGN_STATUSES.ARCHIVED) {
    throw new AppError(422, 'CAMPAIGN_ARCHIVED', 'Archived campaigns cannot be modified.');
  }

  if (payload.name !== undefined) campaign.name = payload.name;
  if (payload.description !== undefined) campaign.description = payload.description;
  if (payload.channel !== undefined) campaign.channel = payload.channel;
  if (payload.audienceCriteria !== undefined) campaign.audienceCriteria = payload.audienceCriteria;
  if (payload.targetLeadCount !== undefined) campaign.targetLeadCount = payload.targetLeadCount;
  if (payload.startDate !== undefined) campaign.startDate = payload.startDate;
  if (payload.endDate !== undefined) campaign.endDate = payload.endDate;

  if (campaign.startDate && campaign.endDate && campaign.endDate < campaign.startDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'endDate must be on or after startDate.', [
      { field: 'endDate', message: 'endDate must be on or after startDate.' },
    ]);
  }

  await campaign.save();
  return enrichSingleCampaign(campaign);
}

/**
 * Transitions a campaign through its allowed lifecycle states.
 */
export async function transitionCampaignStatus(actor, campaignId, { status }) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'manage' });

  const allowedNext = ALLOWED_CAMPAIGN_TRANSITIONS[campaign.status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      422,
      'INVALID_CAMPAIGN_TRANSITION',
      `Cannot transition campaign from "${campaign.status}" to "${status}".`,
      [
        {
          field: 'status',
          message:
            allowedNext.length > 0
              ? `Allowed next statuses from "${campaign.status}": ${allowedNext.join(', ')}.`
              : `Campaign is in terminal status "${campaign.status}" and cannot transition further.`,
        },
      ]
    );
  }

  campaign.status = status;
  campaign.archivedAt = status === CAMPAIGN_STATUSES.ARCHIVED ? new Date() : null;
  await campaign.save();

  return enrichSingleCampaign(campaign);
}

/**
 * Lists companies enrolled in a campaign (RBAC-scoped for Sales Reps to owned companies).
 */
export async function listCampaignAccounts(actor, campaignId, query) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'read' });

  const campaignOid = toObjectId(campaignId);
  const companyScope = buildCompanyScopeFilter(actor);

  const companyFilter = { ...companyScope };
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    companyFilter.$or = [{ name: regex }, { domain: regex }];
  }

  const hasCompanyFilter = Object.keys(companyFilter).length > 0;
  let scopedCompanyIds = null;

  if (hasCompanyFilter) {
    const matchingCompanies = await mongoose.connection
      .collection('companies')
      .find(companyFilter, { projection: { _id: 1 } })
      .toArray();
    scopedCompanyIds = matchingCompanies.map((c) => c._id);
  }

  const filter = { campaign: campaignOid };
  if (query.enrollmentStatus) {
    filter.enrollmentStatus = query.enrollmentStatus;
  }
  if (scopedCompanyIds !== null) {
    filter.company = { $in: scopedCompanyIds };
  }

  const skip = (query.page - 1) * query.limit;
  const [accountDocs, total] = await Promise.all([
    CampaignAccount.find(filter).sort({ addedAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
    CampaignAccount.countDocuments(filter),
  ]);

  const companyIds = [...new Set(accountDocs.map((a) => String(a.company)))].map(toObjectId);
  const addedByIds = [...new Set(accountDocs.map((a) => String(a.addedBy)))].map(toObjectId);

  const [companies, users] = await Promise.all([
    companyIds.length > 0
      ? mongoose.connection
          .collection('companies')
          .find(
            { _id: { $in: companyIds } },
            {
              projection: {
                name: 1,
                domain: 1,
                industry: 1,
                country: 1,
                companySize: 1,
                intentScore: 1,
                intentLevel: 1,
                isArchived: 1,
              },
            }
          )
          .toArray()
      : [],
    addedByIds.length > 0
      ? User.find({ _id: { $in: addedByIds } })
          .select('_id name email role')
          .lean()
      : [],
  ]);

  const companyMap = new Map(companies.map((c) => [String(c._id), c]));
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const accounts = accountDocs.map((doc) => ({
    ...doc,
    id: String(doc._id),
    companySummary: companyMap.get(String(doc.company)) || null,
    addedByUser: userMap.get(String(doc.addedBy)) || null,
  }));

  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: { accounts },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

/**
 * Enrolls companies into a campaign manually or via audienceCriteria inside a transaction,
 * rejecting archived campaigns/companies and preventing duplicate associations.
 */
export async function enrollCampaignAccounts(actor, campaignId, payload) {
  const existingCampaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, existingCampaign, { action: 'manage' });

  if (existingCampaign.status === CAMPAIGN_STATUSES.ARCHIVED) {
    throw new AppError(
      422,
      'CAMPAIGN_ARCHIVED',
      'Cannot enroll companies into an archived campaign.'
    );
  }

  return runInTransaction(async (session) => {
    const campaign = await Campaign.findById(campaignId).session(session);
    if (!campaign) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign not found.');
    }
    if (campaign.status === CAMPAIGN_STATUSES.ARCHIVED) {
      throw new AppError(
        422,
        'CAMPAIGN_ARCHIVED',
        'Cannot enroll companies into an archived campaign.'
      );
    }

    let candidateCompanyOids = [];

    if (Array.isArray(payload.companyIds) && payload.companyIds.length > 0) {
      const requestedOids = payload.companyIds.map(toObjectId);
      const validCompanies = await mongoose.connection
        .collection('companies')
        .find(
          { _id: { $in: requestedOids }, isArchived: false },
          { projection: { _id: 1 }, session }
        )
        .toArray();

      if (validCompanies.length !== requestedOids.length) {
        throw new AppError(
          404,
          'RESOURCE_NOT_FOUND',
          'One or more specified companies were not found or are archived.'
        );
      }

      candidateCompanyOids = validCompanies.map((c) => c._id);
    } else if (payload.applyCriteria === true) {
      const criteria = campaign.audienceCriteria || {};
      const matchFilter = { isArchived: false };

      if (criteria.industry) {
        matchFilter.industry = new RegExp(`^${escapeRegex(criteria.industry)}$`, 'i');
      }
      if (criteria.country) {
        matchFilter.country = new RegExp(`^${escapeRegex(criteria.country)}$`, 'i');
      }
      if (typeof criteria.minIntentScore === 'number') {
        matchFilter.intentScore = { $gte: criteria.minIntentScore };
      }
      if (Array.isArray(criteria.companySizes) && criteria.companySizes.length > 0) {
        matchFilter.companySize = { $in: criteria.companySizes };
      }

      const matchingCompanies = await mongoose.connection
        .collection('companies')
        .find(matchFilter, { projection: { _id: 1 }, session })
        .toArray();

      candidateCompanyOids = matchingCompanies.map((c) => c._id);
    }

    if (candidateCompanyOids.length === 0) {
      return {
        enrolledCount: 0,
        skippedCount: 0,
        totalCandidates: 0,
      };
    }

    const existingRecords = await CampaignAccount.find({
      campaign: campaign._id,
      company: { $in: candidateCompanyOids },
    })
      .select('company')
      .session(session)
      .lean();

    const existingCompanyIdSet = new Set(existingRecords.map((r) => String(r.company)));
    const toInsert = candidateCompanyOids
      .filter((oid) => !existingCompanyIdSet.has(String(oid)))
      .map((companyOid) => ({
        campaign: campaign._id,
        company: companyOid,
        enrollmentStatus: ENROLLMENT_STATUSES.TARGETED,
        addedBy: actor.id,
        addedAt: new Date(),
      }));

    if (toInsert.length > 0) {
      await CampaignAccount.insertMany(toInsert, { session, ordered: true });
    }

    return {
      enrolledCount: toInsert.length,
      skippedCount: candidateCompanyOids.length - toInsert.length,
      totalCandidates: candidateCompanyOids.length,
    };
  });
}

/**
 * Updates the enrollmentStatus of a company within a campaign.
 */
export async function updateCampaignAccountStatus(
  actor,
  campaignId,
  companyId,
  { enrollmentStatus }
) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'manage' });

  if (campaign.status === CAMPAIGN_STATUSES.ARCHIVED) {
    throw new AppError(
      422,
      'CAMPAIGN_ARCHIVED',
      'Cannot modify target accounts on an archived campaign.'
    );
  }

  const updated = await CampaignAccount.findOneAndUpdate(
    { campaign: toObjectId(campaignId), company: toObjectId(companyId) },
    { $set: { enrollmentStatus } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign target company association not found.');
  }

  return {
    ...updated,
    id: String(updated._id),
  };
}

/**
 * Removes a company association from a campaign.
 */
export async function removeCampaignAccount(actor, campaignId, companyId) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'manage' });

  if (campaign.status === CAMPAIGN_STATUSES.ARCHIVED) {
    throw new AppError(
      422,
      'CAMPAIGN_ARCHIVED',
      'Cannot remove target companies from an archived campaign.'
    );
  }

  const deleted = await CampaignAccount.findOneAndDelete({
    campaign: toObjectId(campaignId),
    company: toObjectId(companyId),
  }).lean();

  if (!deleted) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Campaign target company association not found.');
  }

  return {
    removed: true,
    campaignId: String(campaignId),
    companyId: String(companyId),
  };
}

/**
 * Lists non-archived Leads and ERP enquiries eligible for manual campaign attribution
 * (Admin, Sales Manager, and Marketing Manager only).
 */
export async function listAttributionCandidates(actor, campaignId, query) {
  const campaign = await Campaign.findById(campaignId);
  assertCampaignAccess(actor, campaign, { action: 'read' });

  const filter = { isArchived: false };
  if (query.source) {
    filter.source = query.source;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: regex }, { enquiryCompanyName: regex }];
  }

  const skip = (query.page - 1) * query.limit;
  const leadsCol = mongoose.connection.collection('leads');

  const [leadDocs, total] = await Promise.all([
    leadsCol
      .find(filter, {
        projection: {
          title: 1,
          company: 1,
          isVerifiedCompany: 1,
          enquiryCompanyName: 1,
          source: 1,
          campaign: 1,
          status: 1,
          estimatedValue: 1,
          createdAt: 1,
        },
      })
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    leadsCol.countDocuments(filter),
  ]);

  const companyIds = [...new Set(leadDocs.map((l) => (l.company ? String(l.company) : null)).filter(Boolean))].map(toObjectId);
  const campaignIds = [...new Set(leadDocs.map((l) => (l.campaign ? String(l.campaign) : null)).filter(Boolean))].map(toObjectId);

  const [companies, campaigns] = await Promise.all([
    companyIds.length > 0
      ? mongoose.connection
          .collection('companies')
          .find({ _id: { $in: companyIds } }, { projection: { name: 1, domain: 1 } })
          .toArray()
      : [],
    campaignIds.length > 0
      ? Campaign.find({ _id: { $in: campaignIds } }).select('_id name channel status').lean()
      : [],
  ]);

  const companyMap = new Map(companies.map((c) => [String(c._id), c]));
  const campaignMap = new Map(campaigns.map((c) => [String(c._id), c]));

  const candidates = leadDocs.map((lead) => ({
    ...lead,
    id: String(lead._id),
    companySummary: lead.company ? companyMap.get(String(lead.company)) || null : null,
    campaignSummary: lead.campaign ? campaignMap.get(String(lead.campaign)) || null : null,
  }));

  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  return {
    data: { candidates },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}
