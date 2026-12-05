import mongoose from 'mongoose';
import { Activity } from '../activities/activity.model.js';
import { INTENT_LEVELS } from './company.model.js';
import { Company } from './company.model.js';
import { USER_ROLES, User } from '../users/user.model.js';

/**
 * Canonical 10 demo-company profiles for the MarketPulse / NexusERP ecosystem.
 * Each company has a distinct identity and unique `domain` used for idempotent
 * initialization without creating duplicates.
 *
 * Includes `Nexus` (`nothing.com`) as a pre-existing MarketPulse CRM company.
 */
export const DEMO_COMPANY_PROFILES = Object.freeze([
  {
    name: 'Nexus',
    domain: 'nothing.com',
    website: 'https://nothing.com',
    industry: 'Technology & Consulting',
    country: 'United States',
    city: 'San Francisco',
    location: 'San Francisco, CA',
    companySize: 'medium',
    status: 'prospect',
    employeeCount: 180,
    annualRevenue: 24000000,
  },
  {
    name: 'Aura Jewels Pvt Ltd',
    domain: 'aurajewels.com',
    website: 'https://aurajewels.com',
    industry: 'Fine Jewellery Manufacturing',
    country: 'India',
    city: 'Mumbai',
    location: 'Mumbai, Maharashtra',
    companySize: 'medium',
    status: 'prospect',
    employeeCount: 240,
    annualRevenue: 32000000,
  },
  {
    name: 'Lumina Retail Ltd',
    domain: 'luminaretail.com',
    website: 'https://luminaretail.com',
    industry: 'Luxury Retail',
    country: 'United Kingdom',
    city: 'London',
    location: 'London, UK',
    companySize: 'large',
    status: 'prospect',
    employeeCount: 620,
    annualRevenue: 85000000,
  },
  {
    name: 'KaratCraft Exports',
    domain: 'karatcraft.in',
    website: 'https://karatcraft.in',
    industry: 'Gemstone & Bullion Exports',
    country: 'India',
    city: 'Surat',
    location: 'Surat, Gujarat',
    companySize: 'large',
    status: 'prospect',
    employeeCount: 510,
    annualRevenue: 74000000,
  },
  {
    name: 'Solitaire Vault Corp',
    domain: 'solitairevault.com',
    website: 'https://solitairevault.com',
    industry: 'Diamond Wholesale',
    country: 'United States',
    city: 'New York',
    location: 'New York, NY',
    companySize: 'enterprise',
    status: 'prospect',
    employeeCount: 1450,
    annualRevenue: 210000000,
  },
  {
    name: 'Verve Ornaments Co',
    domain: 'verveornaments.com',
    website: 'https://verveornaments.com',
    industry: 'Bridal & Fashion Jewellery',
    country: 'India',
    city: 'Jaipur',
    location: 'Jaipur, Rajasthan',
    companySize: 'small',
    status: 'prospect',
    employeeCount: 65,
    annualRevenue: 6500000,
  },
  {
    name: 'CrownLine Bullion',
    domain: 'crownlinebullion.ae',
    website: 'https://crownlinebullion.ae',
    industry: 'Precious Metals Trading',
    country: 'United Arab Emirates',
    city: 'Dubai',
    location: 'Dubai, UAE',
    companySize: 'enterprise',
    status: 'prospect',
    employeeCount: 1100,
    annualRevenue: 340000000,
  },
  {
    name: 'Aurelia Atelier GmbH',
    domain: 'aurelia-atelier.de',
    website: 'https://aurelia-atelier.de',
    industry: 'Bespoke Jewellery Design',
    country: 'Germany',
    city: 'Munich',
    location: 'Munich, Bavaria',
    companySize: 'small',
    status: 'prospect',
    employeeCount: 42,
    annualRevenue: 5200000,
  },
  {
    name: 'Meridian Watch & Gem',
    domain: 'meridianwatchgem.ch',
    website: 'https://meridianwatchgem.ch',
    industry: 'Horology & Luxury Goods',
    country: 'Switzerland',
    city: 'Geneva',
    location: 'Geneva, Switzerland',
    companySize: 'medium',
    status: 'prospect',
    employeeCount: 310,
    annualRevenue: 58000000,
  },
  {
    name: 'Pacific Pearl Holdings',
    domain: 'pacificpearl.sg',
    website: 'https://pacificpearl.sg',
    industry: 'Retail & Supply Chain',
    country: 'Singapore',
    city: 'Singapore',
    location: 'Singapore',
    companySize: 'large',
    status: 'prospect',
    employeeCount: 780,
    annualRevenue: 112000000,
  },
]);

const OWNER_ROLE_PRIORITY = [
  USER_ROLES.SALES_MANAGER,
  USER_ROLES.ADMIN,
  USER_ROLES.SALES_REP,
];

/**
 * Resolves a default active owner for newly created demo companies.
 * Returns `null` if no eligible user exists yet (e.g. before `bootstrapAdmin.js`).
 */
export async function resolveDefaultDemoOwner() {
  for (const role of OWNER_ROLE_PRIORITY) {
    const user = await User.findOne({ role, isActive: true })
      .sort({ createdAt: 1, _id: 1 })
      .select('_id role')
      .lean();
    if (user) {
      return user._id;
    }
  }
  return null;
}

/**
 * Idempotently ensures all 10 configured demo companies exist in MarketPulse CRM
 * and are marked `isDemoAccount: true`.
 *
 * - Matches existing companies strictly by canonical `domain`.
 * - Preserves existing CRM company IDs, owners, scores, and profile fields when
 *   a configured company (such as pre-existing `Nexus` at `nothing.com`) already exists.
 * - Never creates duplicate companies when run repeatedly.
 * - Skips gracefully without error if no eligible owner user exists yet.
 *
 * @param {{ logger?: import('pino').Logger, ownerId?: mongoose.Types.ObjectId | string }} [options]
 * @returns {Promise<{ created: number, updated: number, unchanged: number, skipped: number, totalDemoCompanies: number }>}
 */
export async function ensureDemoCompanies({ logger, ownerId } = {}) {
  const resolvedOwnerId = ownerId
    ? new mongoose.Types.ObjectId(String(ownerId))
    : await resolveDefaultDemoOwner();

  if (!resolvedOwnerId) {
    if (logger) {
      logger.warn(
        'Skipping demo company initialization: no active Admin, Sales Manager, or Sales Rep user exists yet.'
      );
    }
    const existingCount = await Company.countDocuments({ isDemoAccount: true, isArchived: false });
    return {
      created: 0,
      updated: 0,
      unchanged: 0,
      skipped: DEMO_COMPANY_PROFILES.length,
      totalDemoCompanies: existingCount,
    };
  }

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;

  for (const profile of DEMO_COMPANY_PROFILES) {
    const existing = await Company.findOne({ domain: profile.domain });

    if (existing) {
      if (existing.isArchived) {
        skipped += 1;
        if (logger) {
          logger.warn(
            { domain: profile.domain, companyId: String(existing._id) },
            'Configured demo company is archived; leaving archived state untouched.'
          );
        }
        continue;
      }

      if (existing.isDemoAccount !== true) {
        existing.isDemoAccount = true;
        await existing.save();
        updated += 1;
      } else {
        unchanged += 1;
      }
      continue;
    }

    await Company.create({
      ...profile,
      owner: resolvedOwnerId,
      isDemoAccount: true,
      isArchived: false,
    });
    created += 1;
  }

  const totalDemoCompanies = await Company.countDocuments({
    isDemoAccount: true,
    isArchived: false,
  });

  if (logger) {
    logger.info(
      { created, updated, unchanged, skipped, totalDemoCompanies },
      'Demo companies initialization complete'
    );
  }

  return { created, updated, unchanged, skipped, totalDemoCompanies };
}

/**
 * Safely resets demo activity timelines and intent scores for the 10 configured
 * demo companies without deleting unrelated CRM user data (users, non-demo
 * companies, campaigns, tasks, or existing company IDs/owners).
 *
 * @param {{ logger?: import('pino').Logger, ownerId?: mongoose.Types.ObjectId | string }} [options]
 * @returns {Promise<{ deletedActivities: number, resetCompanies: number, ensureResult: object }>}
 */
export async function resetDemoCompanies({ logger, ownerId } = {}) {
  const demoDomains = DEMO_COMPANY_PROFILES.map((profile) => profile.domain);

  const demoCompanies = await Company.find({ domain: { $in: demoDomains } })
    .select('_id')
    .lean();

  const demoCompanyIds = demoCompanies.map((c) => c._id);

  let deletedActivities = 0;
  let resetCompanies = 0;

  if (demoCompanyIds.length > 0) {
    const activityDeleteResult = await Activity.deleteMany({
      company: { $in: demoCompanyIds },
    });
    deletedActivities = activityDeleteResult.deletedCount || 0;

    const companyResetResult = await Company.updateMany(
      { _id: { $in: demoCompanyIds } },
      {
        $set: {
          intentScore: 0,
          intentLevel: INTENT_LEVELS.LOW,
          lastActivityAt: null,
          isDemoAccount: true,
          isArchived: false,
          archivedAt: null,
        },
      }
    );
    resetCompanies = companyResetResult.modifiedCount || 0;
  }

  const ensureResult = await ensureDemoCompanies({ logger, ownerId });

  if (logger) {
    logger.info(
      { deletedActivities, resetCompanies, ...ensureResult },
      'Demo companies reset and reinitialization complete'
    );
  }

  return {
    deletedActivities,
    resetCompanies,
    ensureResult,
  };
}
