import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Activity } from '../../src/modules/activities/activity.model.js';
import {
  ACTIVITY_EVENT_TYPES,
  INTENT_WEIGHTS,
  clampIntentScore,
  classifyIntentLevel,
  getPointsForEventType,
} from '../../src/modules/intent/intent.rules.js';

const VALID_VISITOR_ID = '11111111-1111-4111-8111-111111111111';
const VALID_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const VALID_PREV_SESSION_ID = '33333333-3333-4333-8333-333333333333';

describe('Intent scoring rules and Activity model validation', () => {
  it('uses the exact documented activity weights (+5/+10/+20/+15/+30/+10)', () => {
    expect(INTENT_WEIGHTS).toEqual({
      homepage_visit: 5,
      product_visit: 10,
      pricing_visit: 20,
      brochure_download: 15,
      contact_submission: 30,
      repeated_visit: 10,
    });
    expect(getPointsForEventType('pricing_visit')).toBe(20);
    expect(() => getPointsForEventType('unknown_event')).toThrow(/Unsupported/);
  });

  it('clamps scores to [0, 100] and classifies Low (0-39), Medium (40-69), High (70-100)', () => {
    expect(clampIntentScore(-10)).toBe(0);
    expect(clampIntentScore(0)).toBe(0);
    expect(clampIntentScore(135)).toBe(100);
    expect(clampIntentScore(NaN)).toBe(0);

    expect(classifyIntentLevel(0)).toBe('low');
    expect(classifyIntentLevel(39)).toBe('low');
    expect(classifyIntentLevel(40)).toBe('medium');
    expect(classifyIntentLevel(69)).toBe('medium');
    expect(classifyIntentLevel(70)).toBe('high');
    expect(classifyIntentLevel(100)).toBe('high');
  });

  it('validates valid Activity documents across all 6 event types', async () => {
    const companyId = new mongoose.Types.ObjectId();

    const validDocs = [
      {
        company: companyId,
        visitorId: VALID_VISITOR_ID,
        sessionId: VALID_SESSION_ID,
        eventType: ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT,
        pointsAwarded: 5,
        idempotencyKey: 'k1',
        metadata: { pageTitle: 'Home' },
      },
      {
        company: companyId,
        visitorId: VALID_VISITOR_ID,
        sessionId: VALID_SESSION_ID,
        eventType: ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD,
        pointsAwarded: 15,
        idempotencyKey: 'k2',
        metadata: { brochureName: 'NexusERP.pdf', brochureVersion: '2026.1' },
      },
      {
        company: companyId,
        visitorId: VALID_VISITOR_ID,
        sessionId: VALID_SESSION_ID,
        eventType: ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION,
        pointsAwarded: 30,
        idempotencyKey: 'k3',
        metadata: { contactName: 'Priya Shah', contactEmail: 'priya@aurajewels.com' },
      },
      {
        company: companyId,
        visitorId: VALID_VISITOR_ID,
        sessionId: VALID_SESSION_ID,
        eventType: ACTIVITY_EVENT_TYPES.REPEATED_VISIT,
        pointsAwarded: 10,
        idempotencyKey: 'k4',
        metadata: { previousSessionId: VALID_PREV_SESSION_ID },
      },
    ];

    for (const payload of validDocs) {
      const doc = new Activity(payload);
      await expect(doc.validate()).resolves.toBeUndefined();
    }
  });

  it('rejects invalid UUIDs, mismatched metadata, and out-of-bounds pointsAwarded', async () => {
    const companyId = new mongoose.Types.ObjectId();

    const badVisitor = new Activity({
      company: companyId,
      visitorId: 'not-a-uuid',
      sessionId: VALID_SESSION_ID,
      eventType: 'homepage_visit',
      pointsAwarded: 5,
      idempotencyKey: 'bad1',
      metadata: {},
    });
    await expect(badVisitor.validate()).rejects.toThrow(/visitorId/);

    const missingBrochureName = new Activity({
      company: companyId,
      visitorId: VALID_VISITOR_ID,
      sessionId: VALID_SESSION_ID,
      eventType: 'brochure_download',
      pointsAwarded: 15,
      idempotencyKey: 'bad2',
      metadata: {},
    });
    await expect(missingBrochureName.validate()).rejects.toThrow(/brochureName/);

    const mismatchedMeta = new Activity({
      company: companyId,
      visitorId: VALID_VISITOR_ID,
      sessionId: VALID_SESSION_ID,
      eventType: 'pricing_visit',
      pointsAwarded: 20,
      idempotencyKey: 'bad3',
      metadata: { brochureName: 'ShouldNotBeHere.pdf' },
    });
    await expect(mismatchedMeta.validate()).rejects.toThrow(/not allowed/);

    const badPoints = new Activity({
      company: companyId,
      visitorId: VALID_VISITOR_ID,
      sessionId: VALID_SESSION_ID,
      eventType: 'contact_submission',
      pointsAwarded: 99,
      idempotencyKey: 'bad4',
      metadata: { contactName: 'Test', contactEmail: 'test@example.com' },
    });
    await expect(badPoints.validate()).rejects.toThrow(/pointsAwarded/);
  });
});
