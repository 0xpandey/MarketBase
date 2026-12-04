import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_LEAD_TRANSITIONS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  Lead,
  TERMINAL_LEAD_STATUSES,
  VALID_LEAD_SOURCES,
  VALID_LEAD_STATUSES,
} from '../../src/modules/leads/lead.model.js';

describe('Lead model schema validation & canonical pipeline constants (unit)', () => {
  const validCompanyId = new mongoose.Types.ObjectId();
  const validUserId = new mongoose.Types.ObjectId();

  it('defines the exact 7 canonical pipeline stages and transition rules', () => {
    expect(VALID_LEAD_STATUSES).toEqual([
      'new',
      'contacted',
      'qualified',
      'proposal',
      'negotiation',
      'converted',
      'lost',
    ]);
    expect(TERMINAL_LEAD_STATUSES).toEqual(['converted', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.new).toEqual(['contacted', 'qualified', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.contacted).toEqual(['qualified', 'proposal', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.qualified).toEqual(['proposal', 'negotiation', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.proposal).toEqual(['negotiation', 'converted', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.negotiation).toEqual(['converted', 'lost']);
    expect(ALLOWED_LEAD_TRANSITIONS.converted).toEqual([]);
    expect(ALLOWED_LEAD_TRANSITIONS.lost).toEqual([]);
    expect(VALID_LEAD_SOURCES).toEqual(['erp_enquiry', 'campaign', 'manual', 'outbound']);
  });

  it('validates a standard verified CRM lead with expected defaults', async () => {
    const lead = new Lead({
      title: '  Enterprise ERP Rollout  ',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.MANUAL,
      estimatedValue: 45000,
    });

    await expect(lead.validate()).resolves.toBeUndefined();
    expect(lead.title).toBe('Enterprise ERP Rollout');
    expect(lead.status).toBe(LEAD_STATUSES.NEW);
    expect(lead.isVerifiedCompany).toBe(true);
    expect(lead.isArchived).toBe(false);
    expect(lead.estimatedValue).toBe(45000);
  });

  it('validates an unverified public enquiry lead without a company', async () => {
    const lead = new Lead({
      title: 'Website Demo Enquiry',
      company: null,
      isVerifiedCompany: false,
      enquiryCompanyName: 'Apex Gems Co.',
      assignedTo: validUserId,
      source: LEAD_SOURCES.ERP_ENQUIRY,
    });

    await expect(lead.validate()).resolves.toBeUndefined();
  });

  it('rejects verified lead without company and unverified lead without enquiryCompanyName', async () => {
    const verifiedMissingCompany = new Lead({
      title: 'Missing Company',
      isVerifiedCompany: true,
      assignedTo: validUserId,
      source: LEAD_SOURCES.MANUAL,
    });
    await expect(verifiedMissingCompany.validate()).rejects.toThrow(/Company is required/);

    const unverifiedMissingName = new Lead({
      title: 'Missing Enquiry Name',
      isVerifiedCompany: false,
      company: null,
      assignedTo: validUserId,
      source: LEAD_SOURCES.ERP_ENQUIRY,
    });
    await expect(unverifiedMissingName.validate()).rejects.toThrow(
      /Enquiry company name is required/
    );
  });

  it('enforces lostReason and convertedAt invariants', async () => {
    const lostWithoutReason = new Lead({
      title: 'Lost Deal',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.OUTBOUND,
      status: LEAD_STATUSES.LOST,
    });
    await expect(lostWithoutReason.validate()).rejects.toThrow(/Lost reason is required/);

    const openWithLostReason = new Lead({
      title: 'Open Deal',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.OUTBOUND,
      status: LEAD_STATUSES.NEW,
      lostReason: 'Budget frozen',
    });
    await expect(openWithLostReason.validate()).rejects.toThrow(/only be set when lead status is lost/);

    const convertedWithoutTimestamp = new Lead({
      title: 'Won Deal',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.MANUAL,
      status: LEAD_STATUSES.CONVERTED,
    });
    await expect(convertedWithoutTimestamp.validate()).rejects.toThrow(
      /Converted timestamp is required/
    );
  });

  it('rejects negative estimatedValue, invalid status/source, and unknown fields', async () => {
    const negativeValue = new Lead({
      title: 'Negative',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.MANUAL,
      estimatedValue: -10,
    });
    await expect(negativeValue.validate()).rejects.toThrow(/cannot be negative/);

    const invalidStatus = new Lead({
      title: 'Bad Status',
      company: validCompanyId,
      assignedTo: validUserId,
      source: LEAD_SOURCES.MANUAL,
      status: 'won',
    });
    await expect(invalidStatus.validate()).rejects.toThrow(/Status must be one of/);

    expect(
      () =>
        new Lead({
          title: 'Unknown Field',
          company: validCompanyId,
          assignedTo: validUserId,
          source: LEAD_SOURCES.MANUAL,
          unexpectedField: 'nope',
        })
    ).toThrow();
  });
});
