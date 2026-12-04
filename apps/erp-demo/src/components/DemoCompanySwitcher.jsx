import { useState } from 'react';
import { useDemoTracking } from '../tracking/DemoContext.jsx';

/**
 * Top utility bar allowing visitors to select a predefined Demo Company
 * or reset their browser session to test repeated-visit scoring.
 */
export function DemoCompanySwitcher() {
  const {
    demoCompanies,
    isLoadingCompanies,
    companiesError,
    reloadCompanies,
    selectedCompanyId,
    setSelectedCompanyId,
    handleResetSession,
  } = useDemoTracking();

  const [sessionNotice, setSessionNotice] = useState('');

  function onResetSession() {
    handleResetSession();
    setSessionNotice('New session started');
    setTimeout(() => setSessionNotice(''), 2500);
  }

  return (
    <div className="bg-erp-navy text-white text-[12px] leading-[16px] py-2 px-4">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-200">
          NexusERP Demonstration Site — Local MarketPulse Ecosystem (Port 5174)
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="demo-company-select" className="text-slate-300 font-medium">
            Demo Mode: Viewing as
          </label>

          {isLoadingCompanies ? (
            <span className="text-slate-300">Loading companies...</span>
          ) : companiesError ? (
            <div className="flex items-center gap-2">
              <span className="text-amber-300" role="status">
                Demo companies unavailable
              </span>
              <button
                type="button"
                onClick={reloadCompanies}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium"
              >
                Retry
              </button>
            </div>
          ) : (
            <select
              id="demo-company-select"
              aria-label="Select Demo Company"
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="h-7 px-2 rounded bg-slate-800 border border-slate-600 text-white text-[12px] focus:outline-none focus:ring-1 focus:ring-erp-gold"
            >
              <option value="">
                {demoCompanies.length === 0
                  ? 'No demo companies configured'
                  : 'Anonymous Visitor (Email match on Contact)'}
              </option>
              {demoCompanies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onResetSession}
            className="h-7 px-2.5 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-medium transition-colors"
          >
            Reset Session
          </button>

          {sessionNotice && (
            <span role="status" className="text-emerald-300 text-[11px] font-medium">
              {sessionNotice}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
