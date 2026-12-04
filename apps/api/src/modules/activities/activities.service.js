import mongoose from 'mongoose';
import { AppError } from '../../shared/AppError.js';
import { assertValidObjectId } from '../../shared/objectId.js';
import { runInTransaction } from '../../shared/transaction.js';
import { assertCompanyAccess } from '../auth/authorization.policy.js';
import { Company } from '../companies/company.model.js';
import { Contact } from '../contacts/contact.model.js';
import { ACTIVITY_EVENT_TYPES, getPointsForEventType } from '../intent/intent.rules.js';
import { recalculateCompanyScore } from '../intent/intent.service.js';
import { LEAD_SOURCES, LEAD_STATUSES, Lead } from '../leads/lead.model.js';
import { USER_ROLES, User } from '../users/user.model.js';
import { Activity } from './activity.model.js';

const PAGE_VIEW_EVENTS = new Set([
  ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT,
  ACTIVITY_EVENT_TYPES.PRODUCT_VISIT,
  ACTIVITY_EVENT_TYPES.PRICING_VISIT,
]);

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.co.uk',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'zoho.com',
  'gmx.com',
  'mail.com',
  'rediffmail.com',
  'yandex.com',
  'tutanota.com',
]);

function toObjectId(id) {
  return new mongoose.Types.ObjectId(assertValidObjectId(id, 'id'));
}

function extractEmailDomain(email) {
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) return '';
  return email.slice(atIndex + 1).trim().toLowerCase();
}

function parseContactName(fullName) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return {
      firstName: parts[0] || 'Visitor',
      lastName: '-',
    };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function buildRepeatIdempotencyKey(visitorId, companyId, sessionId) {
  return `repeat:${visitorId}:${String(companyId)}:${sessionId}`;
}

async function resolveCompanyForIngestion(payload, session) {
  if (payload.demoCompanyId) {
    const company = await Company.findOne({
      _id: toObjectId(payload.demoCompanyId),
      isArchived: false,
    }).session(session);

    if (!company) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Demo company not found.');
    }

    if (company.isDemoAccount !== true) {
      throw new AppError(
        400,
        'INVALID_DEMO_COMPANY',
        'Selected company is not an active demo account.'
      );
    }

    return { company, isVerifiedAssociation: true };
  }

  // Corporate email-domain matching associates the enquiry with an existing Company,
  // but does NOT establish email ownership or company verification (Option B).
  if (payload.eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
    const emailDomain = extractEmailDomain(payload.metadata.contactEmail);
    if (emailDomain && !CONSUMER_EMAIL_DOMAINS.has(emailDomain)) {
      const matched = await Company.findOne({
        domain: emailDomain,
        isArchived: false,
      }).session(session);

      if (matched) {
        return { company: matched, isVerifiedAssociation: false };
      }
    }
  }

  return { company: null, isVerifiedAssociation: false };
}

async function resolveTriageOwner(session) {
  const salesManager = await User.findOne({
    role: USER_ROLES.SALES_MANAGER,
    isActive: true,
  })
    .sort({ createdAt: 1, _id: 1 })
    .session(session);

  if (salesManager) {
    return salesManager;
  }

  const admin = await User.findOne({
    role: USER_ROLES.ADMIN,
    isActive: true,
  })
    .sort({ createdAt: 1, _id: 1 })
    .session(session);

  if (!admin) {
    throw new AppError(
      503,
      'TRIAGE_OWNER_UNAVAILABLE',
      'No active Sales Manager or Admin is available to receive enquiries.'
    );
  }

  return admin;
}

async function findExistingIdempotentResult(payload, repeatKey) {
  if (payload.eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
    const existingLead = await Lead.findOne({ enquiryIdempotencyKey: payload.idempotencyKey }).lean();
    if (existingLead) {
      const existingActivity = await Activity.findOne({ idempotencyKey: payload.idempotencyKey }).lean();
      let companySummary = null;
      if (existingLead.company) {
        companySummary = await Company.findById(existingLead.company)
          .select('intentScore intentLevel lastActivityAt')
          .lean();
      }
      return {
        matched: true,
        result: {
          statusCode: 200,
          data: {
            deduplicated: true,
            activityId: existingActivity?._id || null,
            leadId: existingLead._id,
            companyId: existingLead.company || null,
            isVerifiedCompany: Boolean(existingLead.isVerifiedCompany),
            intentScore: companySummary?.intentScore ?? null,
            intentLevel: companySummary?.intentLevel ?? null,
          },
        },
      };
    }
  }

  const existingPrimary = await Activity.findOne({ idempotencyKey: payload.idempotencyKey }).lean();
  if (existingPrimary) {
    const companySummary = await Company.findById(existingPrimary.company)
      .select('intentScore intentLevel lastActivityAt')
      .lean();
    return {
      matched: true,
      result: {
        statusCode: 200,
        data: {
          deduplicated: true,
          activityId: existingPrimary._id,
          companyId: existingPrimary.company,
          isVerifiedCompany: true,
          intentScore: companySummary?.intentScore ?? 0,
          intentLevel: companySummary?.intentLevel ?? 'low',
        },
      },
    };
  }

  if (PAGE_VIEW_EVENTS.has(payload.eventType) && payload.demoCompanyId) {
    const existingSessionVisit = await Activity.findOne({
      visitorId: payload.visitorId,
      company: toObjectId(payload.demoCompanyId),
      sessionId: payload.sessionId,
      eventType: payload.eventType,
    }).lean();

    if (existingSessionVisit) {
      const companySummary = await Company.findById(existingSessionVisit.company)
        .select('intentScore intentLevel lastActivityAt')
        .lean();
      return {
        matched: true,
        result: {
          statusCode: 200,
          data: {
            deduplicated: true,
            activityId: existingSessionVisit._id,
            companyId: existingSessionVisit.company,
            isVerifiedCompany: true,
            intentScore: companySummary?.intentScore ?? 0,
            intentLevel: companySummary?.intentLevel ?? 'low',
          },
        },
      };
    }
  }

  return { matched: false, repeatKey };
}

/**
 * Lists predefined active demo companies for the NexusERP Company Switcher.
 *
 * @returns {Promise<Array<{ id: string, name: string }>>}
 */
export async function listDemoCompanies() {
  const companies = await Company.find({
    isDemoAccount: true,
    isArchived: false,
  })
    .select('_id name')
    .sort({ name: 1, _id: 1 })
    .lean();

  return companies.map((company) => ({
    id: String(company._id),
    name: company.name,
  }));
}

/**
 * Executes a single transactional ingestion attempt.
 */
async function executeIngestTransaction(payload, { skipRepeat = false } = {}) {
  return runInTransaction(async (session) => {
    const now = new Date();
    const { company: resolvedCompany, isVerifiedAssociation } =
      await resolveCompanyForIngestion(payload, session);

    if (!resolvedCompany) {
      // Unverified public contact_submission enquiry
      const enquiryCompanyName = payload.metadata.companyName?.trim();
      if (!enquiryCompanyName) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Company name is required when your email domain does not match a registered account.',
          [
            {
              field: 'metadata.companyName',
              message: 'Company name is required for unverified enquiries.',
            },
          ]
        );
      }

      const existingLead = await Lead.findOne({
        enquiryIdempotencyKey: payload.idempotencyKey,
      }).session(session);

      if (existingLead) {
        return {
          statusCode: 200,
          data: {
            deduplicated: true,
            activityId: null,
            leadId: existingLead._id,
            companyId: null,
            isVerifiedCompany: false,
            intentScore: null,
            intentLevel: null,
          },
        };
      }

      const triageOwner = await resolveTriageOwner(session);
      const title =
        payload.metadata.enquirySubject || `ERP Enquiry from ${enquiryCompanyName}`;

      const [createdLead] = await Lead.create(
        [
          {
            title: title.slice(0, 160),
            company: null,
            isVerifiedCompany: false,
            enquiryCompanyName,
            enquiryIdempotencyKey: payload.idempotencyKey,
            contact: null,
            assignedTo: triageOwner._id,
            source: LEAD_SOURCES.ERP_ENQUIRY,
            campaign: null,
            status: LEAD_STATUSES.NEW,
            notes: payload.metadata.enquiryMessage || '',
          },
        ],
        { session }
      );

      return {
        statusCode: 201,
        data: {
          deduplicated: false,
          activity: null,
          repeatedVisitActivity: null,
          lead: createdLead.toJSON(),
          companyId: null,
          isVerifiedCompany: false,
          intentScore: null,
          intentLevel: null,
        },
      };
    }

    // Verified / Demo Company path
    if (payload.eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
      const existingLead = await Lead.findOne({
        enquiryIdempotencyKey: payload.idempotencyKey,
      }).session(session);

      if (existingLead) {
        const existingActivity = await Activity.findOne({
          idempotencyKey: payload.idempotencyKey,
        }).session(session);
        return {
          statusCode: 200,
          data: {
            deduplicated: true,
            activityId: existingActivity?._id || null,
            leadId: existingLead._id,
            companyId: resolvedCompany._id,
            isVerifiedCompany: Boolean(existingLead.isVerifiedCompany),
            intentScore: resolvedCompany.intentScore,
            intentLevel: resolvedCompany.intentLevel,
          },
        };
      }
    }

    const existingPrimary = await Activity.findOne({
      idempotencyKey: payload.idempotencyKey,
    }).session(session);

    if (existingPrimary) {
      return {
        statusCode: 200,
        data: {
          deduplicated: true,
          activityId: existingPrimary._id,
          companyId: resolvedCompany._id,
          isVerifiedCompany: true,
          intentScore: resolvedCompany.intentScore,
          intentLevel: resolvedCompany.intentLevel,
        },
      };
    }

    if (PAGE_VIEW_EVENTS.has(payload.eventType)) {
      const existingSessionVisit = await Activity.findOne({
        visitorId: payload.visitorId,
        company: resolvedCompany._id,
        sessionId: payload.sessionId,
        eventType: payload.eventType,
      }).session(session);

      if (existingSessionVisit) {
        return {
          statusCode: 200,
          data: {
            deduplicated: true,
            activityId: existingSessionVisit._id,
            companyId: resolvedCompany._id,
            isVerifiedCompany: true,
            intentScore: resolvedCompany.intentScore,
            intentLevel: resolvedCompany.intentLevel,
          },
        };
      }
    }

    // Check repeated visit in a new session for the same visitorId + company
    let repeatedVisitActivity = null;
    if (!skipRepeat) {
      const repeatKey = buildRepeatIdempotencyKey(
        payload.visitorId,
        resolvedCompany._id,
        payload.sessionId
      );

      const [priorSessionActivity, existingRepeat] = await Promise.all([
        Activity.findOne({
          visitorId: payload.visitorId,
          company: resolvedCompany._id,
          sessionId: { $ne: payload.sessionId },
        })
          .sort({ occurredAt: -1 })
          .session(session),
        Activity.findOne({ idempotencyKey: repeatKey }).session(session),
      ]);

      if (priorSessionActivity && !existingRepeat) {
        const [createdRepeat] = await Activity.create(
          [
            {
              company: resolvedCompany._id,
              contact: null,
              visitorId: payload.visitorId,
              sessionId: payload.sessionId,
              eventType: ACTIVITY_EVENT_TYPES.REPEATED_VISIT,
              pointsAwarded: getPointsForEventType(ACTIVITY_EVENT_TYPES.REPEATED_VISIT),
              idempotencyKey: repeatKey,
              metadata: {
                previousSessionId: priorSessionActivity.sessionId,
              },
              occurredAt: now,
            },
          ],
          { session }
        );
        repeatedVisitActivity = createdRepeat.toJSON();
      }
    }

    // For contact_submission: upsert Contact only for verified demoCompanyId associations.
    // Domain-matched submissions defer Contact creation until CRM verification (Option B).
    let contactId = null;
    let createdLead = null;

    if (payload.eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
      if (isVerifiedAssociation) {
        const { firstName, lastName } = parseContactName(payload.metadata.contactName);
        let contact = await Contact.findOne({
          company: resolvedCompany._id,
          email: payload.metadata.contactEmail,
        }).session(session);

        if (!contact) {
          const [insertedContact] = await Contact.create(
            [
              {
                company: resolvedCompany._id,
                firstName,
                lastName,
                email: payload.metadata.contactEmail,
                owner: resolvedCompany.owner,
              },
            ],
            { session }
          );
          contact = insertedContact;
        }

        if (!contact.isArchived) {
          contactId = contact._id;
        }
      }

      const leadTitle =
        payload.metadata.enquirySubject ||
        `ERP Enquiry from ${payload.metadata.contactName}`;

      const enquiryCompanyName = isVerifiedAssociation
        ? null
        : payload.metadata.companyName?.trim() || resolvedCompany.name;

      const [insertedLead] = await Lead.create(
        [
          {
            title: leadTitle.slice(0, 160),
            company: resolvedCompany._id,
            isVerifiedCompany: isVerifiedAssociation,
            enquiryCompanyName,
            enquiryIdempotencyKey: payload.idempotencyKey,
            contact: contactId,
            assignedTo: resolvedCompany.owner,
            source: LEAD_SOURCES.ERP_ENQUIRY,
            campaign: null,
            status: LEAD_STATUSES.NEW,
            notes: payload.metadata.enquiryMessage || '',
          },
        ],
        { session }
      );
      createdLead = insertedLead.toJSON();
    }

    const [createdActivity] = await Activity.create(
      [
        {
          company: resolvedCompany._id,
          contact: contactId,
          visitorId: payload.visitorId,
          sessionId: payload.sessionId,
          eventType: payload.eventType,
          ...(payload.pageUrl ? { pageUrl: payload.pageUrl } : {}),
          pointsAwarded: getPointsForEventType(payload.eventType),
          idempotencyKey: payload.idempotencyKey,
          metadata: payload.metadata,
          occurredAt: now,
        },
      ],
      { session }
    );

    const scoreResult = await recalculateCompanyScore(resolvedCompany._id, {
      session,
      lastActivityAt: now,
    });

    return {
      statusCode: 201,
      data: {
        deduplicated: false,
        activity: createdActivity.toJSON(),
        repeatedVisitActivity,
        lead: createdLead,
        companyId: resolvedCompany._id,
        isVerifiedCompany: isVerifiedAssociation,
        intentScore: scoreResult.intentScore,
        intentLevel: scoreResult.intentLevel,
      },
    };
  });
}

/**
 * Ingests an ERP demo activity event with transactional consistency, idempotency,
 * repeated-visit detection, and targeted E11000 concurrent conflict recovery.
 */
export async function ingestActivity(payload) {
  try {
    return await executeIngestTransaction(payload, { skipRepeat: false });
  } catch (err) {
    if (err && err.code === 11000) {
      const keyPattern = err.keyPattern || {};
      const keyValue = err.keyValue || {};

      // Case 1: Concurrent duplicate on Leads.enquiryIdempotencyKey or Activities.idempotencyKey
      if (
        keyPattern.enquiryIdempotencyKey ||
        keyValue.enquiryIdempotencyKey === payload.idempotencyKey ||
        keyValue.idempotencyKey === payload.idempotencyKey
      ) {
        const existing = await findExistingIdempotentResult(payload);
        if (existing.matched) {
          return existing.result;
        }
      }

      // Case 2: Concurrent conflict specifically on repeat:<visitorId>:<companyId>:<sessionId>
      if (
        typeof keyValue.idempotencyKey === 'string' &&
        keyValue.idempotencyKey.startsWith('repeat:')
      ) {
        try {
          return await executeIngestTransaction(payload, { skipRepeat: true });
        } catch (retryErr) {
          if (retryErr && retryErr.code === 11000) {
            const existing = await findExistingIdempotentResult(payload);
            if (existing.matched) {
              return existing.result;
            }
          }
          throw retryErr;
        }
      }

      // Fallback lookup if keyValue wasn't populated by driver
      const existing = await findExistingIdempotentResult(payload);
      if (existing.matched) {
        return existing.result;
      }

      // If primary doesn't exist yet, the conflict was likely on repeatKey
      return executeIngestTransaction(payload, { skipRepeat: true });
    }

    throw err;
  }
}

/**
 * Lists paginated activities for a specific company, enforcing RBAC and ownership.
 */
export async function listCompanyActivities(actor, companyId, query) {
  const objectId = toObjectId(companyId);
  const company = await Company.findOne({ _id: objectId, isArchived: false }).lean();
  assertCompanyAccess(actor, company, { action: 'read' });

  const filter = { company: objectId };
  if (query.eventType) {
    filter.eventType = query.eventType;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [activities, total] = await Promise.all([
    Activity.find(filter).sort({ occurredAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Activity.countDocuments(filter),
  ]);

  return {
    data: { activities },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
