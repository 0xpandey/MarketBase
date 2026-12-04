import { useEffect, useRef } from 'react';
import { useDemoTracking } from './DemoContext.jsx';
import { trackPageView } from './tracker.js';

/**
 * Emits a page-view activity event when a demoCompanyId is active.
 * Deduplicates identical (companyId, sessionId, eventType) calls in the same render lifecycle.
 */
export function usePageActivityTracking(eventType, pageTitle, pageUrl) {
  const { selectedCompanyId, visitorId, sessionId } = useDemoTracking();
  const lastTrackedRef = useRef('');

  useEffect(() => {
    if (!selectedCompanyId) {
      lastTrackedRef.current = '';
      return;
    }

    const dedupSignature = `${selectedCompanyId}:${sessionId}:${eventType}`;
    if (lastTrackedRef.current === dedupSignature) {
      return;
    }
    lastTrackedRef.current = dedupSignature;

    trackPageView({
      eventType,
      pageTitle,
      pageUrl,
      demoCompanyId: selectedCompanyId,
      visitorId,
      sessionId,
    });
  }, [eventType, pageTitle, pageUrl, selectedCompanyId, visitorId, sessionId]);
}
