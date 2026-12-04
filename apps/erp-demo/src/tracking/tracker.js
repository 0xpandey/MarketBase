import { apiClient } from '../services/apiClient.js';

const VISITOR_STORAGE_KEY = 'mp_erp_visitor';
const SESSION_STORAGE_KEY = 'mp_erp_session_id';
const DEMO_COMPANY_STORAGE_KEY = 'mp_erp_demo_company_id';
const VISITOR_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback for constrained test environments
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = Math.floor(Math.random() * 16);
    const val = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Returns a persistent visitorId stored in localStorage with a 90-day expiry.
 */
export function getOrCreateVisitorId() {
  try {
    const raw = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        isValidUuid(parsed.id) &&
        typeof parsed.expiresAt === 'number' &&
        parsed.expiresAt > Date.now()
      ) {
        return parsed.id;
      }
    }
  } catch {
    // Ignore storage read/parse errors and generate fresh ID
  }

  const nextId = generateUuid();
  try {
    window.localStorage.setItem(
      VISITOR_STORAGE_KEY,
      JSON.stringify({ id: nextId, expiresAt: Date.now() + VISITOR_TTL_MS })
    );
  } catch {
    // Ignore storage write errors
  }
  return nextId;
}

/**
 * Returns the current tab sessionId from sessionStorage, or creates one.
 */
export function getOrCreateSessionId() {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (isValidUuid(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage read errors
  }

  const nextId = generateUuid();
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, nextId);
  } catch {
    // Ignore storage write errors
  }
  return nextId;
}

/**
 * Forces a fresh sessionId in sessionStorage so repeated_visit can be tested.
 */
export function resetSessionId() {
  const nextId = generateUuid();
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, nextId);
  } catch {
    // Ignore storage write errors
  }
  return nextId;
}

export function getStoredDemoCompanyId() {
  try {
    return window.sessionStorage.getItem(DEMO_COMPANY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredDemoCompanyId(companyId) {
  try {
    if (companyId) {
      window.sessionStorage.setItem(DEMO_COMPANY_STORAGE_KEY, companyId);
    } else {
      window.sessionStorage.removeItem(DEMO_COMPANY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Deterministic idempotencyKey for page-view events within a session.
 */
export function buildPageViewIdempotencyKey({ visitorId, companyId, sessionId, eventType }) {
  return `${visitorId}:${companyId}:${sessionId}:${eventType}`;
}

/**
 * Fetches active demo-eligible companies for the Demo Company Switcher.
 */
export async function fetchDemoCompanies(client = apiClient) {
  const res = await client.get('/activities/demo-companies');
  return res?.data?.companies || [];
}

/**
 * Emits a non-blocking page-view activity event when a demoCompanyId is active.
 */
export async function trackPageView(
  { eventType, pageTitle, pageUrl, demoCompanyId, visitorId, sessionId },
  client = apiClient
) {
  if (!demoCompanyId) {
    return { tracked: false, reason: 'NO_DEMO_COMPANY' };
  }

  const resolvedVisitorId = visitorId || getOrCreateVisitorId();
  const resolvedSessionId = sessionId || getOrCreateSessionId();
  const idempotencyKey = buildPageViewIdempotencyKey({
    visitorId: resolvedVisitorId,
    companyId: demoCompanyId,
    sessionId: resolvedSessionId,
    eventType,
  });

  try {
    const res = await client.post('/activities/ingest', {
      visitorId: resolvedVisitorId,
      sessionId: resolvedSessionId,
      eventType,
      idempotencyKey,
      demoCompanyId,
      ...(pageUrl ? { pageUrl } : {}),
      metadata: {
        ...(pageTitle ? { pageTitle } : {}),
      },
    });
    return { tracked: true, data: res?.data || null };
  } catch (err) {
    return { tracked: false, error: err };
  }
}

/**
 * Emits a brochure_download activity event.
 */
export async function trackBrochureDownload(
  { brochureName, brochureVersion, demoCompanyId, idempotencyKey, visitorId, sessionId, pageUrl },
  client = apiClient
) {
  if (!demoCompanyId) {
    return { tracked: false, reason: 'NO_DEMO_COMPANY' };
  }

  const resolvedVisitorId = visitorId || getOrCreateVisitorId();
  const resolvedSessionId = sessionId || getOrCreateSessionId();

  const res = await client.post('/activities/ingest', {
    visitorId: resolvedVisitorId,
    sessionId: resolvedSessionId,
    eventType: 'brochure_download',
    idempotencyKey: idempotencyKey || generateUuid(),
    demoCompanyId,
    ...(pageUrl ? { pageUrl } : {}),
    metadata: {
      brochureName,
      ...(brochureVersion ? { brochureVersion } : {}),
    },
  });

  return { tracked: true, data: res?.data || null };
}

/**
 * Submits a contact_submission enquiry event (works with or without demoCompanyId).
 */
export async function submitContactEnquiry(
  {
    contactName,
    contactEmail,
    companyName,
    enquirySubject,
    enquiryMessage,
    demoCompanyId,
    idempotencyKey,
    visitorId,
    sessionId,
    pageUrl,
  },
  client = apiClient
) {
  const resolvedVisitorId = visitorId || getOrCreateVisitorId();
  const resolvedSessionId = sessionId || getOrCreateSessionId();

  const metadata = {
    contactName,
    contactEmail,
    ...(companyName ? { companyName } : {}),
    ...(enquirySubject ? { enquirySubject } : {}),
    ...(enquiryMessage ? { enquiryMessage } : {}),
  };

  const res = await client.post('/activities/ingest', {
    visitorId: resolvedVisitorId,
    sessionId: resolvedSessionId,
    eventType: 'contact_submission',
    idempotencyKey: idempotencyKey || generateUuid(),
    ...(demoCompanyId ? { demoCompanyId } : {}),
    ...(pageUrl ? { pageUrl } : {}),
    metadata,
  });

  return res?.data || null;
}
