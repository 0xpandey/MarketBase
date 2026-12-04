import { INTENT_LEVELS } from '../companies/company.model.js';

export const ACTIVITY_EVENT_TYPES = Object.freeze({
  HOMEPAGE_VISIT: 'homepage_visit',
  PRODUCT_VISIT: 'product_visit',
  PRICING_VISIT: 'pricing_visit',
  BROCHURE_DOWNLOAD: 'brochure_download',
  CONTACT_SUBMISSION: 'contact_submission',
  REPEATED_VISIT: 'repeated_visit',
});

export const VALID_ACTIVITY_EVENT_TYPES = Object.freeze(Object.values(ACTIVITY_EVENT_TYPES));

export const CLIENT_INGESTABLE_EVENT_TYPES = Object.freeze([
  ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT,
  ACTIVITY_EVENT_TYPES.PRODUCT_VISIT,
  ACTIVITY_EVENT_TYPES.PRICING_VISIT,
  ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD,
  ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION,
]);

export const INTENT_WEIGHTS = Object.freeze({
  [ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT]: 5,
  [ACTIVITY_EVENT_TYPES.PRODUCT_VISIT]: 10,
  [ACTIVITY_EVENT_TYPES.PRICING_VISIT]: 20,
  [ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD]: 15,
  [ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION]: 30,
  [ACTIVITY_EVENT_TYPES.REPEATED_VISIT]: 10,
});

export const INTENT_SCORE_BOUNDS = Object.freeze({
  MIN: 0,
  MAX: 100,
  LOW_MAX: 39,
  MEDIUM_MAX: 69,
});

/**
 * Returns the deterministic point weight for a canonical activity eventType.
 *
 * @param {string} eventType
 * @returns {number}
 */
export function getPointsForEventType(eventType) {
  if (!Object.prototype.hasOwnProperty.call(INTENT_WEIGHTS, eventType)) {
    throw new Error(`Unsupported activity eventType "${eventType}" for intent scoring.`);
  }
  return INTENT_WEIGHTS[eventType];
}

/**
 * Clamps a raw cumulative score to [0, 100].
 *
 * @param {number} rawScore
 * @returns {number}
 */
export function clampIntentScore(rawScore) {
  if (!Number.isFinite(rawScore)) {
    return INTENT_SCORE_BOUNDS.MIN;
  }
  return Math.min(INTENT_SCORE_BOUNDS.MAX, Math.max(INTENT_SCORE_BOUNDS.MIN, Math.round(rawScore)));
}

/**
 * Maps a normalized intent score (0–100) to its canonical intent level.
 * - 0–39: low
 * - 40–69: medium
 * - 70–100: high
 *
 * @param {number} score
 * @returns {'low' | 'medium' | 'high'}
 */
export function classifyIntentLevel(score) {
  const clamped = clampIntentScore(score);
  if (clamped <= INTENT_SCORE_BOUNDS.LOW_MAX) {
    return INTENT_LEVELS.LOW;
  }
  if (clamped <= INTENT_SCORE_BOUNDS.MEDIUM_MAX) {
    return INTENT_LEVELS.MEDIUM;
  }
  return INTENT_LEVELS.HIGH;
}
