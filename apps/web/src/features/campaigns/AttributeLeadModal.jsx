import { useCallback, useEffect, useState } from 'react';
import {
  LEAD_SOURCES,
  SOURCE_LABELS,
  STAGE_BADGE_CLASSES,
  STAGE_LABELS,
  formatCurrency,
} from '../leads/leadConstants.js';
import { attributeLeadCampaign, listAttributionCandidates } from './campaignsApi.js';

export function AttributeLeadModal({
  isOpen,
  campaignId,
  campaignName,
  onClose,
  onAttributed,
}) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [attributingId, setAttributingId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchCandidates = useCallback(async () => {
    if (!isOpen || !campaignId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await listAttributionCandidates(campaignId, {
        search: debouncedSearch || undefined,
        source: sourceFilter || undefined,
        limit: 20,
      });
      setCandidates(res.candidates);
    } catch (err) {
      setError(err?.message || 'Unable to load eligible leads.');
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, campaignId, debouncedSearch, sourceFilter]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  if (!isOpen) return null;

  async function handleAttribute(lead) {
    const leadId = lead.id || String(lead._id);
    setAttributingId(leadId);
    setError(null);
    try {
      const updated = await attributeLeadCampaign(leadId, campaignId);
      onAttributed(updated);
      await fetchCandidates();
    } catch (err) {
      setError(err?.message || 'Unable to attribute lead.');
    } finally {
      setAttributingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attribute-lead-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-modal border border-hairline bg-surface shadow-popover">
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <div>
            <h2
              id="attribute-lead-modal-title"
              className="text-[16px] font-semibold text-ink-primary"
            >
              Attribute Lead or ERP Enquiry
            </h2>
            <p className="text-[12px] text-ink-muted">
              Manual attribution to <span className="font-medium text-ink-primary">{campaignName}</span>{' '}
              preserves original source and verification status.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] font-medium text-ink-muted hover:text-ink-primary"
          >
            Close
          </button>
        </div>

        <div className="px-5 py-3 border-b border-hairline flex flex-col sm:flex-row gap-2">
          <input
            type="search"
            aria-label="Search leads or enquiry companies"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lead title or enquiry company..."
            className="flex-1 h-9 px-3 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
          <select
            aria-label="Filter candidates by source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            <option value="">All Sources</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>
                {SOURCE_LABELS[src]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[13px] text-[#991b1b]"
            >
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((item) => (
                <div key={item} className="h-14 rounded-control bg-subtle animate-pulse" />
              ))}
            </div>
          ) : candidates.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-ink-muted">
              No eligible leads or ERP enquiries match your search.
            </p>
          ) : (
            <ul className="divide-y divide-hairline border border-hairline rounded-card">
              {candidates.map((lead) => {
                const leadId = lead.id || String(lead._id);
                const alreadyAttributedHere =
                  lead.campaign && String(lead.campaign) === String(campaignId);
                const companyName =
                  lead.companySummary?.name || lead.enquiryCompanyName || 'Unlinked Company';

                return (
                  <li
                    key={leadId}
                    className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium text-ink-primary truncate">
                          {lead.title}
                        </span>
                        <span
                          className={[
                            'inline-flex items-center px-2 py-0.5 rounded-control border text-[11.5px] font-medium',
                            STAGE_BADGE_CLASSES[lead.status] || STAGE_BADGE_CLASSES.new,
                          ].join(' ')}
                        >
                          {STAGE_LABELS[lead.status] || lead.status}
                        </span>
                        {lead.isVerifiedCompany === false && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[11.5px] font-medium text-[#92400e]">
                            Unverified Company
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] text-ink-secondary">
                        {companyName} · Source: {SOURCE_LABELS[lead.source] || lead.source} · Value:{' '}
                        <span className="tabular-nums">{formatCurrency(lead.estimatedValue)}</span>
                        {lead.campaignSummary && !alreadyAttributedHere && (
                          <span className="text-ink-muted">
                            {' '}
                            · Current: {lead.campaignSummary.name}
                          </span>
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={alreadyAttributedHere || attributingId === leadId}
                      onClick={() => handleAttribute(lead)}
                      className={[
                        'shrink-0 h-8 px-3 rounded-control text-[12.5px] font-medium transition-colors',
                        alreadyAttributedHere
                          ? 'border border-hairline bg-subtle text-ink-muted cursor-not-allowed'
                          : 'bg-brand-primary text-white hover:bg-brand-hover disabled:opacity-50',
                      ].join(' ')}
                    >
                      {alreadyAttributedHere
                        ? 'Attributed'
                        : attributingId === leadId
                          ? 'Attributing...'
                          : lead.campaign
                            ? 'Reattribute Here'
                            : 'Attribute'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
