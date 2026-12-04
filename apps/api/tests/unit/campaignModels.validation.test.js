import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import {
  ALLOWED_CAMPAIGN_TRANSITIONS,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_STATUSES,
  Campaign,
} from '../../src/modules/campaigns/campaign.model.js';
import {
  CampaignAccount,
  ENROLLMENT_STATUSES,
} from '../../src/modules/campaigns/campaignAccount.model.js';

describe('Campaign & CampaignAccount model validation (unit)', () => {
  const userId = new mongoose.Types.ObjectId();
  const campaignId = new mongoose.Types.ObjectId();
  const companyId = new mongoose.Types.ObjectId();

  it('validates a valid Campaign document with audienceCriteria and defaults status to draft', () => {
    const doc = new Campaign({
      name: 'Q2 Jewellery India ABM',
      description: 'Targeted outreach for high-intent jewellery accounts.',
      channel: CAMPAIGN_CHANNELS.MULTI_CHANNEL,
      audienceCriteria: {
        industry: 'Jewellery',
        country: 'India',
        minIntentScore: 60,
        companySizes: ['medium', 'large'],
      },
      targetLeadCount: 25,
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2026-06-30T23:59:59.999Z'),
      createdBy: userId,
    });

    const err = doc.validateSync();
    expect(err).toBeUndefined();
    expect(doc.status).toBe(CAMPAIGN_STATUSES.DRAFT);
  });

  it('rejects invalid channel, invalid date range, and out-of-range minIntentScore', () => {
    const doc = new Campaign({
      name: 'Invalid Campaign',
      channel: 'tv_ads',
      audienceCriteria: {
        minIntentScore: 120,
        companySizes: ['gigantic'],
      },
      startDate: new Date('2026-06-01T00:00:00.000Z'),
      endDate: new Date('2026-05-01T00:00:00.000Z'),
      createdBy: userId,
    });

    const err = doc.validateSync();
    expect(err).toBeDefined();
    expect(err.errors.channel).toBeDefined();
    expect(err.errors.endDate).toBeDefined();
    expect(err.errors['audienceCriteria.minIntentScore']).toBeDefined();
    expect(err.errors['audienceCriteria.companySizes.0']).toBeDefined();
  });

  it('rejects unknown fields on Campaign and CampaignAccount due to strict: throw', () => {
    expect(
      () =>
        new Campaign({
          name: 'Strict Test',
          channel: CAMPAIGN_CHANNELS.EMAIL,
          createdBy: userId,
          budget: 50000,
        })
    ).toThrow();

    expect(
      () =>
        new CampaignAccount({
          campaign: campaignId,
          company: companyId,
          addedBy: userId,
          unexpectedField: true,
        })
    ).toThrow();
  });

  it('validates CampaignAccount enrollment statuses and allowed campaign transitions', () => {
    const acc = new CampaignAccount({
      campaign: campaignId,
      company: companyId,
      addedBy: userId,
    });
    expect(acc.validateSync()).toBeUndefined();
    expect(acc.enrollmentStatus).toBe(ENROLLMENT_STATUSES.TARGETED);

    expect(ALLOWED_CAMPAIGN_TRANSITIONS.draft).toEqual(['active', 'archived']);
    expect(ALLOWED_CAMPAIGN_TRANSITIONS.active).toEqual(['paused', 'completed', 'archived']);
    expect(ALLOWED_CAMPAIGN_TRANSITIONS.archived).toEqual([]);
  });
});
