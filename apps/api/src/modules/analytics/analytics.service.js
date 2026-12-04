import { Activity } from '../activities/activity.model.js';
import { buildCompanyScopeFilter, buildLeadScopeFilter } from '../auth/authorization.policy.js';
import { Campaign, CAMPAIGN_STATUSES, VALID_CAMPAIGN_STATUSES } from '../campaigns/campaign.model.js';
import { CampaignAccount, ENROLLMENT_STATUSES } from '../campaigns/campaignAccount.model.js';
import { Company, INTENT_LEVELS } from '../companies/company.model.js';
import { VALID_ACTIVITY_EVENT_TYPES } from '../intent/intent.rules.js';
import { Lead, LEAD_STATUSES, VALID_LEAD_SOURCES, VALID_LEAD_STATUSES } from '../leads/lead.model.js';
import { USER_ROLES } from '../users/user.model.js';

function roundToOneDecimal(num) {
  return Math.round(num * 10) / 10;
}

function computeDeltaPercent(current, previous) {
  if (previous === null || previous === undefined || previous === 0) {
    return null;
  }
  return roundToOneDecimal(((current - previous) / previous) * 100);
}

function buildScopeMetadata(actor) {
  const companyScope = actor.role === USER_ROLES.SALES_REP ? 'owned_only' : 'all';
  let leadScope = 'all';
  if (actor.role === USER_ROLES.SALES_REP) {
    leadScope = 'assigned_only';
  } else if (actor.role === USER_ROLES.MARKETING_MANAGER) {
    leadScope = 'campaign_attributed_only';
  }

  return {
    role: actor.role,
    companyScope,
    leadScope,
  };
}

function serializeDateRange(query) {
  return {
    range: query.range,
    startDate: query.startDate.toISOString(),
    endDate: query.endDate.toISOString(),
    timezone: 'UTC',
    comparisonValid: query.comparisonValid,
    comparisonReason: query.comparisonReason,
    granularity: query.granularity,
  };
}

function buildScopedCompanyMatchPrefix(companyScope) {
  const match = { 'companyDoc.isArchived': false };
  if (companyScope.owner) {
    match['companyDoc.owner'] = companyScope.owner;
  }
  return match;
}

/**
 * Computes Overview KPIs using MongoDB aggregations scoped to the caller's RBAC policy.
 */
export async function getOverviewAnalytics(actor, query) {
  const leadScope = buildLeadScopeFilter(actor);
  const companyScope = buildCompanyScopeFilter(actor);
  const baseLeadMatch = { isArchived: false, ...leadScope };
  const baseCompanyMatch = { isArchived: false, ...companyScope };

  const leadFacetStages = {
    total: [{ $count: 'count' }],
    newInRange: [
      { $match: { createdAt: { $gte: query.startDate, $lte: query.endDate } } },
      { $count: 'count' },
    ],
    convertedInRange: [
      {
        $match: {
          status: LEAD_STATUSES.CONVERTED,
          convertedAt: { $gte: query.startDate, $lte: query.endDate },
        },
      },
      { $count: 'count' },
    ],
  };

  if (query.comparisonValid) {
    leadFacetStages.newPrev = [
      { $match: { createdAt: { $gte: query.prevStartDate, $lt: query.prevEndDate } } },
      { $count: 'count' },
    ];
    leadFacetStages.convertedPrev = [
      {
        $match: {
          status: LEAD_STATUSES.CONVERTED,
          convertedAt: { $gte: query.prevStartDate, $lt: query.prevEndDate },
        },
      },
      { $count: 'count' },
    ];
  }

  const [leadAgg, companyAgg, activeCampaignsCount] = await Promise.all([
    Lead.aggregate([{ $match: baseLeadMatch }, { $facet: leadFacetStages }]),
    Company.aggregate([
      { $match: baseCompanyMatch },
      {
        $group: {
          _id: null,
          totalCompanies: { $sum: 1 },
          highIntentCompanies: {
            $sum: { $cond: [{ $eq: ['$intentLevel', INTENT_LEVELS.HIGH] }, 1, 0] },
          },
        },
      },
    ]),
    Campaign.countDocuments({ status: CAMPAIGN_STATUSES.ACTIVE }),
  ]);

  const leadFacet = leadAgg[0] || {};
  const totalLeadsVal = leadFacet.total?.[0]?.count ?? 0;
  const newLeadsVal = leadFacet.newInRange?.[0]?.count ?? 0;
  const newLeadsPrev = query.comparisonValid ? (leadFacet.newPrev?.[0]?.count ?? 0) : null;
  const convertedLeadsVal = leadFacet.convertedInRange?.[0]?.count ?? 0;
  const convertedLeadsPrev = query.comparisonValid
    ? (leadFacet.convertedPrev?.[0]?.count ?? 0)
    : null;

  const companySummary = companyAgg[0] || { totalCompanies: 0, highIntentCompanies: 0 };

  return {
    scope: buildScopeMetadata(actor),
    dateRange: serializeDateRange(query),
    kpis: {
      totalLeads: {
        value: totalLeadsVal,
        definition:
          'All non-archived Leads visible in your RBAC scope (current snapshot, not date-filtered).',
        dateField: null,
        isDateFiltered: false,
        previousValue: null,
        deltaPercent: null,
      },
      newLeads: {
        value: newLeadsVal,
        definition: 'Non-archived Leads in your RBAC scope created within the selected date range.',
        dateField: 'createdAt',
        isDateFiltered: true,
        previousValue: newLeadsPrev,
        deltaPercent: query.comparisonValid ? computeDeltaPercent(newLeadsVal, newLeadsPrev) : null,
      },
      totalCompanies: {
        value: companySummary.totalCompanies,
        definition:
          'All non-archived Companies visible in your RBAC scope (current snapshot, not date-filtered).',
        dateField: null,
        isDateFiltered: false,
        previousValue: null,
        deltaPercent: null,
      },
      highIntentCompanies: {
        value: companySummary.highIntentCompanies,
        definition:
          'Non-archived Companies in your RBAC scope with stored intentLevel="high" (intentScore >= 70).',
        dateField: null,
        isDateFiltered: false,
        previousValue: null,
        deltaPercent: null,
      },
      activeCampaigns: {
        value: activeCampaignsCount,
        definition: 'Campaigns currently in lifecycle status="active" (platform-wide).',
        dateField: null,
        isDateFiltered: false,
        previousValue: null,
        deltaPercent: null,
      },
      convertedLeads: {
        value: convertedLeadsVal,
        definition:
          'Non-archived Leads in your RBAC scope with status="converted" and convertedAt within the selected date range.',
        dateField: 'convertedAt',
        isDateFiltered: true,
        previousValue: convertedLeadsPrev,
        deltaPercent: query.comparisonValid
          ? computeDeltaPercent(convertedLeadsVal, convertedLeadsPrev)
          : null,
      },
    },
  };
}

/**
 * Computes Lead Pipeline Analytics: status distribution, source distribution,
 * creation trend, and cohort conversion rate.
 */
export async function getLeadsAnalytics(actor, query) {
  const leadScope = buildLeadScopeFilter(actor);
  const baseMatch = { isArchived: false, ...leadScope };
  const dateFormat = query.granularity === 'month' ? '%Y-%m' : '%Y-%m-%d';

  const [aggResult] = await Lead.aggregate([
    { $match: baseMatch },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        bySourceInRange: [
          { $match: { createdAt: { $gte: query.startDate, $lte: query.endDate } } },
          { $group: { _id: '$source', count: { $sum: 1 } } },
        ],
        creationTrend: [
          { $match: { createdAt: { $gte: query.startDate, $lte: query.endDate } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: dateFormat,
                  date: '$createdAt',
                  timezone: 'UTC',
                },
              },
              totalCreated: { $sum: 1 },
              convertedCount: {
                $sum: { $cond: [{ $eq: ['$status', LEAD_STATUSES.CONVERTED] }, 1, 0] },
              },
            },
          },
          { $sort: { _id: 1 } },
        ],
        periodCohort: [
          { $match: { createdAt: { $gte: query.startDate, $lte: query.endDate } } },
          {
            $group: {
              _id: null,
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', LEAD_STATUSES.CONVERTED] }, 1, 0] },
              },
            },
          },
        ],
        allTimeCohort: [
          {
            $group: {
              _id: null,
              totalLeads: { $sum: 1 },
              convertedLeads: {
                $sum: { $cond: [{ $eq: ['$status', LEAD_STATUSES.CONVERTED] }, 1, 0] },
              },
            },
          },
        ],
      },
    },
  ]);

  const statusMap = new Map((aggResult?.byStatus || []).map((row) => [row._id, row.count]));
  const byStatus = VALID_LEAD_STATUSES.map((status) => ({
    status,
    count: statusMap.get(status) ?? 0,
  }));

  const sourceMap = new Map((aggResult?.bySourceInRange || []).map((row) => [row._id, row.count]));
  const bySource = VALID_LEAD_SOURCES.map((source) => ({
    source,
    count: sourceMap.get(source) ?? 0,
  }));

  const creationTrend = (aggResult?.creationTrend || []).map((row) => ({
    period: row._id,
    totalCreated: row.totalCreated,
    convertedCount: row.convertedCount,
  }));

  const periodCohort = aggResult?.periodCohort?.[0] || { totalLeads: 0, convertedLeads: 0 };
  const allTimeCohort = aggResult?.allTimeCohort?.[0] || { totalLeads: 0, convertedLeads: 0 };

  const periodRate =
    periodCohort.totalLeads > 0
      ? roundToOneDecimal((periodCohort.convertedLeads / periodCohort.totalLeads) * 100)
      : null;
  const allTimeRate =
    allTimeCohort.totalLeads > 0
      ? roundToOneDecimal((allTimeCohort.convertedLeads / allTimeCohort.totalLeads) * 100)
      : null;

  return {
    scope: buildScopeMetadata(actor),
    dateRange: serializeDateRange(query),
    byStatus,
    bySource,
    creationTrend,
    conversion: {
      totalLeadsInPeriod: periodCohort.totalLeads,
      convertedLeadsInPeriod: periodCohort.convertedLeads,
      conversionRateInPeriod: periodRate,
      allTimeTotalLeads: allTimeCohort.totalLeads,
      allTimeConvertedLeads: allTimeCohort.convertedLeads,
      allTimeConversionRate: allTimeRate,
      formula:
        '(Non-archived Leads created in selected date range with status="converted" / All non-archived Leads created in selected date range within RBAC scope) * 100',
    },
  };
}

/**
 * Computes Intent Analytics using stored Company.intentScore / Company.intentLevel
 * and Activity point contributions within the selected date range.
 */
export async function getIntentAnalytics(actor, query) {
  const companyScope = buildCompanyScopeFilter(actor);
  const baseCompanyMatch = { isArchived: false, ...companyScope };
  const activityCompanyMatch = buildScopedCompanyMatchPrefix(companyScope);

  const [companyFacetResult, activityBreakdownRaw] = await Promise.all([
    Company.aggregate([
      { $match: baseCompanyMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalCompanies: { $sum: 1 },
                averageIntentScore: { $avg: '$intentScore' },
                low: { $sum: { $cond: [{ $eq: ['$intentLevel', INTENT_LEVELS.LOW] }, 1, 0] } },
                medium: {
                  $sum: { $cond: [{ $eq: ['$intentLevel', INTENT_LEVELS.MEDIUM] }, 1, 0] },
                },
                high: { $sum: { $cond: [{ $eq: ['$intentLevel', INTENT_LEVELS.HIGH] }, 1, 0] } },
              },
            },
          ],
          scoreBuckets: [
            {
              $bucket: {
                groupBy: '$intentScore',
                boundaries: [0, 20, 40, 60, 80, 101],
                default: 'other',
                output: { count: { $sum: 1 } },
              },
            },
          ],
          topCompanies: [
            { $sort: { intentScore: -1, lastActivityAt: -1, _id: 1 } },
            { $limit: 10 },
            {
              $project: {
                _id: 1,
                name: 1,
                industry: 1,
                intentScore: 1,
                intentLevel: 1,
                lastActivityAt: 1,
              },
            },
          ],
        },
      },
    ]),
    Activity.aggregate([
      { $match: { occurredAt: { $gte: query.startDate, $lte: query.endDate } } },
      {
        $lookup: {
          from: 'companies',
          localField: 'company',
          foreignField: '_id',
          as: 'companyDoc',
        },
      },
      { $unwind: '$companyDoc' },
      { $match: activityCompanyMatch },
      {
        $group: {
          _id: '$eventType',
          count: { $sum: 1 },
          totalPointsAwarded: { $sum: '$pointsAwarded' },
        },
      },
    ]),
  ]);

  const facet = companyFacetResult[0] || {};
  const summary = facet.summary?.[0] || {
    totalCompanies: 0,
    averageIntentScore: null,
    low: 0,
    medium: 0,
    high: 0,
  };

  const bucketMap = new Map((facet.scoreBuckets || []).map((b) => [b._id, b.count]));
  const bucketRanges = [
    { boundary: 0, label: '0–19' },
    { boundary: 20, label: '20–39' },
    { boundary: 40, label: '40–59' },
    { boundary: 60, label: '60–79' },
    { boundary: 80, label: '80–100' },
  ];
  const scoreDistribution = bucketRanges.map((b) => ({
    range: b.label,
    count: bucketMap.get(b.boundary) ?? 0,
  }));

  const activityMap = new Map(activityBreakdownRaw.map((row) => [row._id, row]));
  const activityContribution = VALID_ACTIVITY_EVENT_TYPES.map((eventType) => {
    const row = activityMap.get(eventType);
    return {
      eventType,
      count: row?.count ?? 0,
      totalPointsAwarded: row?.totalPointsAwarded ?? 0,
    };
  });

  return {
    scope: buildScopeMetadata(actor),
    dateRange: serializeDateRange(query),
    averageIntentScore:
      summary.averageIntentScore !== null && summary.averageIntentScore !== undefined
        ? roundToOneDecimal(summary.averageIntentScore)
        : null,
    totalCompanies: summary.totalCompanies,
    distributionByLevel: [
      { level: INTENT_LEVELS.LOW, count: summary.low },
      { level: INTENT_LEVELS.MEDIUM, count: summary.medium },
      { level: INTENT_LEVELS.HIGH, count: summary.high },
    ],
    scoreDistribution,
    topCompanies: (facet.topCompanies || []).map((c) => ({
      id: String(c._id),
      name: c.name,
      industry: c.industry,
      intentScore: c.intentScore,
      intentLevel: c.intentLevel,
      lastActivityAt: c.lastActivityAt ? c.lastActivityAt.toISOString() : null,
    })),
    activityContribution,
  };
}

/**
 * Computes Campaign Analytics clearly distinguishing current targeted-company
 * enrollments from period-filtered attributed and converted leads.
 * Note: Activity events are intentionally omitted because the Activity schema
 * has no persisted campaign attribution foreign key (per P6).
 */
export async function getCampaignsAnalytics(actor, query) {
  const leadScope = buildLeadScopeFilter(actor);
  const companyScope = buildCompanyScopeFilter(actor);
  const scopedCompanyMatch = buildScopedCompanyMatchPrefix(companyScope);

  const [lifecycleRaw, activeCampaigns, targetedAgg, leadAgg] = await Promise.all([
    Campaign.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Campaign.find({ status: { $ne: CAMPAIGN_STATUSES.ARCHIVED } })
      .select('_id name status channel updatedAt')
      .sort({ updatedAt: -1 })
      .lean(),
    CampaignAccount.aggregate([
      { $match: { enrollmentStatus: { $ne: ENROLLMENT_STATUSES.EXCLUDED } } },
      {
        $lookup: {
          from: 'companies',
          localField: 'company',
          foreignField: '_id',
          as: 'companyDoc',
        },
      },
      { $unwind: '$companyDoc' },
      { $match: scopedCompanyMatch },
      {
        $group: {
          _id: '$campaign',
          targetedCompanies: { $sum: 1 },
        },
      },
    ]),
    Lead.aggregate([
      {
        $match: {
          isArchived: false,
          campaign: { $ne: null },
          createdAt: { $gte: query.startDate, $lte: query.endDate },
          ...leadScope,
        },
      },
      {
        $group: {
          _id: '$campaign',
          attributedLeads: { $sum: 1 },
          convertedAttributedLeads: {
            $sum: { $cond: [{ $eq: ['$status', LEAD_STATUSES.CONVERTED] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const lifecycleMap = new Map(lifecycleRaw.map((row) => [row._id, row.count]));
  const byLifecycleStatus = VALID_CAMPAIGN_STATUSES.map((status) => ({
    status,
    count: lifecycleMap.get(status) ?? 0,
  }));

  const targetedMap = new Map(targetedAgg.map((row) => [String(row._id), row]));
  const leadMap = new Map(leadAgg.map((row) => [String(row._id), row]));

  const campaignComparisons = activeCampaigns
    .map((campaign) => {
      const cid = String(campaign._id);
      const tEntry = targetedMap.get(cid);
      const lEntry = leadMap.get(cid);

      return {
        id: cid,
        name: campaign.name,
        status: campaign.status,
        channel: campaign.channel,
        targetedCompanies: tEntry?.targetedCompanies ?? 0,
        attributedLeads: lEntry?.attributedLeads ?? 0,
        convertedAttributedLeads: lEntry?.convertedAttributedLeads ?? 0,
      };
    })
    .sort((a, b) => b.attributedLeads - a.attributedLeads || b.targetedCompanies - a.targetedCompanies)
    .slice(0, 10);

  let totalTargetedCompanies = 0;
  let totalAttributedLeads = 0;
  let totalConvertedAttributedLeads = 0;

  for (const c of activeCampaigns) {
    const cid = String(c._id);
    totalTargetedCompanies += targetedMap.get(cid)?.targetedCompanies ?? 0;
    totalAttributedLeads += leadMap.get(cid)?.attributedLeads ?? 0;
    totalConvertedAttributedLeads += leadMap.get(cid)?.convertedAttributedLeads ?? 0;
  }

  return {
    scope: buildScopeMetadata(actor),
    dateRange: serializeDateRange(query),
    byLifecycleStatus,
    summary: {
      targetedCompanies: totalTargetedCompanies,
      attributedLeads: totalAttributedLeads,
      convertedAttributedLeads: totalConvertedAttributedLeads,
    },
    campaigns: campaignComparisons,
  };
}

/**
 * Returns paginated recent buyer activity events scoped to accessible non-archived companies.
 */
export async function getRecentActivitiesAnalytics(actor, query) {
  const companyScope = buildCompanyScopeFilter(actor);
  const scopedCompanyMatch = buildScopedCompanyMatchPrefix(companyScope);

  const activityMatch = {
    occurredAt: { $gte: query.startDate, $lte: query.endDate },
  };
  if (query.eventType) {
    activityMatch.eventType = query.eventType;
  }

  const skip = (query.page - 1) * query.limit;

  const [result] = await Activity.aggregate([
    { $match: activityMatch },
    {
      $lookup: {
        from: 'companies',
        localField: 'company',
        foreignField: '_id',
        as: 'companyDoc',
      },
    },
    { $unwind: '$companyDoc' },
    { $match: scopedCompanyMatch },
    { $sort: { occurredAt: -1, _id: -1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: query.limit },
          {
            $project: {
              _id: 1,
              eventType: 1,
              pointsAwarded: 1,
              occurredAt: 1,
              pageUrl: 1,
              company: {
                _id: '$companyDoc._id',
                name: '$companyDoc.name',
                intentLevel: '$companyDoc.intentLevel',
                intentScore: '$companyDoc.intentScore',
              },
            },
          },
        ],
        totalCount: [{ $count: 'count' }],
      },
    },
  ]);

  const total = result?.totalCount?.[0]?.count ?? 0;
  const totalPages = total === 0 ? 1 : Math.ceil(total / query.limit);

  const items = (result?.items || []).map((item) => ({
    id: String(item._id),
    eventType: item.eventType,
    pointsAwarded: item.pointsAwarded,
    occurredAt: item.occurredAt.toISOString(),
    pageUrl: item.pageUrl || null,
    company: {
      id: String(item.company._id),
      name: item.company.name,
      intentLevel: item.company.intentLevel,
      intentScore: item.company.intentScore,
    },
  }));

  return {
    data: {
      scope: buildScopeMetadata(actor),
      dateRange: serializeDateRange(query),
      items,
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}
