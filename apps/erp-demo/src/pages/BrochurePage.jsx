import { useRef, useState } from 'react';
import { useDemoTracking } from '../tracking/DemoContext.jsx';
import { generateUuid, trackBrochureDownload } from '../tracking/tracker.js';

const BROCHURE_NAME = 'NexusERP_2026_Overview.pdf';
const BROCHURE_VERSION = '2026.1';

function triggerLocalBrochureDownload() {
  try {
    const content = [
      'NexusERP 2026 Product & Architecture Guide',
      `Edition: ${BROCHURE_VERSION}`,
      '',
      'Modules:',
      '- Bullion & Stone Inventory',
      '- Karigar & Job-Work Ledger',
      '- Finance & GST Compliance',
      '- Multi-Branch Wholesale & Showroom Operations',
    ].join('\n');
    const blob = new Blob([content], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = BROCHURE_NAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch {
    // Ignore blob/URL errors in non-DOM test environments
  }
}

/**
 * NexusERP Brochure page with idempotent download tracking.
 */
export function BrochurePage() {
  const { selectedCompanyId, visitorId, sessionId } = useDemoTracking();
  const [isDownloading, setIsDownloading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const pendingKeyRef = useRef('');

  async function handleDownload() {
    setIsDownloading(true);
    setErrorMessage('');
    setStatusMessage('');

    if (!pendingKeyRef.current) {
      pendingKeyRef.current = generateUuid();
    }

    try {
      const result = await trackBrochureDownload({
        brochureName: BROCHURE_NAME,
        brochureVersion: BROCHURE_VERSION,
        demoCompanyId: selectedCompanyId,
        idempotencyKey: pendingKeyRef.current,
        visitorId,
        sessionId,
        pageUrl: '/brochure',
      });

      pendingKeyRef.current = '';
      triggerLocalBrochureDownload();

      if (result.tracked) {
        setStatusMessage(
          result.data?.deduplicated
            ? 'Brochure downloaded (activity already recorded).'
            : 'Brochure downloaded and activity recorded (+15 intent points).'
        );
      } else {
        setStatusMessage(
          'Brochure downloaded. Select a Demo Company in the top bar to record buying intent.'
        );
      }
    } catch (err) {
      setErrorMessage(
        err?.message || 'Unable to record brochure download right now. Please retry.'
      );
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        NexusERP 2026 Product &amp; Architecture Guide
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate">
        Technical overview covering bullion reconciliation, karigar workflows, and ERP deployment.
      </p>

      <div className="mt-8 bg-erp-section border border-erp-border rounded-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-semibold text-erp-navy">{BROCHURE_NAME}</h2>
          <p className="mt-1 text-[13px] text-erp-slate">
            Edition {BROCHURE_VERSION} — Jewellery Manufacturing &amp; Finance Suite
          </p>
        </div>
        <button
          type="button"
          disabled={isDownloading}
          onClick={handleDownload}
          className="inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isDownloading ? 'Preparing Brochure...' : 'Download PDF Brochure'}
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900"
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-card border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-red-900"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="px-3 py-1 rounded-control border border-red-300 bg-white text-[12px] font-medium text-red-900 hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
