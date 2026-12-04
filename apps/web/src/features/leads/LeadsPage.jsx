import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import { CreateLeadModal } from './CreateLeadModal.jsx';
import {
  ALLOWED_TRANSITIONS,
  LEAD_SOURCES,
  LEAD_STAGES,
  SOURCE_LABELS,
  STAGE_LABELS,
  formatCurrency,
  formatShortDate,
} from './leadConstants.js';
import { createLead, linkLeadCompany, listLeads, transitionLeadStatus } from './leadsApi.js';
import { LeadStageBadge } from './LeadStageBadge.jsx';
import { LeadTransitionModal } from './LeadTransitionModal.jsx';
import { LinkVerifyCompanyModal } from './LinkVerifyCompanyModal.jsx';

function renderCompanyCell(lead) {
  if (lead.isVerifiedCompany === false || !lead.company) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[11px] font-medium text-[#92400e]">
          Unverified Enquiry
        </span>
        <span className="text-[12.5px] text-ink-secondary">
          {lead.enquiryCompanyName || 'Unknown Company'}
        </span>
      </div>
    );
  }
  return (
    <span className="text-[13px] text-ink-primary font-medium">
      {lead.companySummary?.name || String(lead.company)}
    </span>
  );
}

/**
 * CRM Leads Pipeline page (`/leads`) with stage summary strip, Table/Board toggle,
 * search, multi-filter bar, pagination, Create Lead modal, and stage transitions.
 */
export function LeadsPage() {
  const { user } = useAuth();
  const canMutateStage = user?.role !== USER_ROLES.MARKETING_MANAGER;
  const canFilterByAssignee =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [viewMode, setViewMode] = useState('table');
  const [leads, setLeads] = useState([]);
  const [stageCounts, setStageCounts] = useState({});
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Filters & query state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [companyFilterObj, setCompanyFilterObj] = useState(null);
  const [campaignFilter, setCampaignFilter] = useState('');
  const [unverifiedOnly, setUnverifiedOnly] = useState(false);
  const [sort, setSort] = useState('-updatedAt');
  const [page, setPage] = useState(1);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [transitionTarget, setTransitionTarget] = useState(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState('');

  const [linkTarget, setLinkTarget] = useState(null);
  const [isLinkingCompany, setIsLinkingCompany] = useState(false);
  const [linkCompanyError, setLinkCompanyError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLeads = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await listLeads({
        search: debouncedSearch,
        status: statusFilter,
        source: sourceFilter,
        assignedTo: canFilterByAssignee ? assignedToFilter.trim() : '',
        company: companyFilter.trim(),
        campaign: campaignFilter.trim(),
        unverifiedOnly: unverifiedOnly ? 'true' : '',
        sort,
        page,
        limit: 20,
      });
      setLeads(result.leads);
      setStageCounts(result.stageCounts);
      setMeta(result.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load leads. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [
    debouncedSearch,
    statusFilter,
    sourceFilter,
    canFilterByAssignee,
    assignedToFilter,
    companyFilter,
    campaignFilter,
    unverifiedOnly,
    sort,
    page,
  ]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const totalAcrossStages = LEAD_STAGES.reduce(
    (sum, stage) => sum + (stageCounts[stage] || 0),
    0
  );

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setSourceFilter('');
    setAssignedToFilter('');
    setCompanyFilter('');
    setCompanyFilterObj(null);
    setCampaignFilter('');
    setUnverifiedOnly(false);
    setSort('-updatedAt');
    setPage(1);
  }

  async function handleCreateLead(payload) {
    setIsCreating(true);
    setCreateError('');
    try {
      const created = await createLead(payload);
      setIsCreateOpen(false);
      setSuccessMessage(`Lead "${created?.title || payload.title}" created.`);
      await fetchLeads();
    } catch (err) {
      setCreateError(err?.message || 'Failed to create lead.');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleTransitionConfirm(payload) {
    if (!transitionTarget) return;
    setIsTransitioning(true);
    setTransitionError('');
    try {
      const updated = await transitionLeadStatus(transitionTarget._id || transitionTarget.id, payload);
      setTransitionTarget(null);
      setSuccessMessage(
        `Lead "${updated?.title || transitionTarget.title}" moved to ${STAGE_LABELS[updated?.status || payload.status]}.`
      );
      await fetchLeads();
    } catch (err) {
      setTransitionError(err?.message || 'Failed to update lead stage.');
    } finally {
      setIsTransitioning(false);
    }
  }

  async function handleLinkCompanyConfirm(payload) {
    if (!linkTarget) return;
    setIsLinkingCompany(true);
    setLinkCompanyError('');
    try {
      const updated = await linkLeadCompany(linkTarget._id || linkTarget.id, payload);
      setLinkTarget(null);
      setSuccessMessage(
        `Lead "${updated?.title || linkTarget.title}" linked to verified company.`
      );
      await fetchLeads();
    } catch (err) {
      setLinkCompanyError(err?.message || 'Failed to link company.');
    } finally {
      setIsLinkingCompany(false);
    }
  }

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      statusFilter ||
      sourceFilter ||
      assignedToFilter ||
      companyFilter ||
      campaignFilter ||
      unverifiedOnly
  );

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Leads
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Manage and advance B2B opportunities across the 7-stage sales pipeline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Leads view mode"
            className="inline-flex rounded-control border border-hairline bg-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`h-8 px-3 rounded-control text-[12.5px] font-medium ${
                viewMode === 'table'
                  ? 'bg-brand-tint text-brand-primary'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              aria-pressed={viewMode === 'board'}
              className={`h-8 px-3 rounded-control text-[12.5px] font-medium ${
                viewMode === 'board'
                  ? 'bg-brand-tint text-brand-primary'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Board
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setIsCreateOpen(true);
            }}
            className="h-9 px-3.5 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
          >
            + New Lead
          </button>
        </div>
      </div>

      {/* Success Banner */}
      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          <span>{successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            className="text-[12px] font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pipeline Stage Summary Strip */}
      <div
        aria-label="Pipeline stage summary"
        className="flex flex-wrap items-center gap-1.5 rounded-card border border-hairline bg-surface p-2"
      >
        <button
          type="button"
          onClick={() => {
            setStatusFilter('');
            setPage(1);
          }}
          className={`h-8 px-3 rounded-control text-[12.5px] font-medium tabular-nums border ${
            statusFilter === ''
              ? 'border-brand-primary bg-brand-tint text-brand-primary'
              : 'border-transparent text-ink-secondary hover:bg-subtle'
          }`}
        >
          All: {totalAcrossStages}
        </button>

        {LEAD_STAGES.map((stage) => (
          <button
            key={stage}
            type="button"
            onClick={() => {
              setStatusFilter(stage);
              setPage(1);
            }}
            className={`h-8 px-3 rounded-control text-[12.5px] font-medium tabular-nums border ${
              statusFilter === stage
                ? 'border-brand-primary bg-brand-tint text-brand-primary'
                : 'border-transparent text-ink-secondary hover:bg-subtle'
            }`}
          >
            {STAGE_LABELS[stage]}: {stageCounts[stage] ?? 0}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="rounded-card border border-hairline bg-surface p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <input
            type="search"
            aria-label="Search leads"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search title or unverified company..."
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          />

          <select
            aria-label="Filter by stage"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          >
            <option value="">All Stages</option>
            {LEAD_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_LABELS[stage]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          >
            <option value="">All Sources</option>
            {LEAD_SOURCES.map((source) => (
              <option key={source} value={source}>
                {SOURCE_LABELS[source]}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort leads"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          >
            <option value="-updatedAt">Sort: Recently Updated</option>
            <option value="-createdAt">Sort: Newest Created</option>
            <option value="-estimatedValue">Sort: Highest Value</option>
            <option value="estimatedValue">Sort: Lowest Value</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canFilterByAssignee && (
            <input
              type="text"
              aria-label="Filter by assigned user ID"
              value={assignedToFilter}
              onChange={(e) => {
                setAssignedToFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Assigned User ID"
              className="h-8 px-2.5 rounded-control border border-strong bg-surface text-[12.5px] text-ink-primary w-48"
            />
          )}

          <div className="w-56">
            <CompanySelector
              id="leads-company-filter"
              label=""
              placeholder="Filter by company..."
              value={companyFilter}
              selectedCompany={companyFilterObj}
              onChange={(nextId, obj) => {
                setCompanyFilter(nextId);
                setCompanyFilterObj(obj);
                setPage(1);
              }}
            />
          </div>

          <input
            type="text"
            aria-label="Filter by campaign ID"
            value={campaignFilter}
            onChange={(e) => {
              setCampaignFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Campaign ID"
            className="h-8 px-2.5 rounded-control border border-strong bg-surface text-[12.5px] text-ink-primary w-48"
          />

          <label className="inline-flex items-center gap-2 text-[12.5px] text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={unverifiedOnly}
              onChange={(e) => {
                setUnverifiedOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded-control border-strong text-brand-primary"
            />
            Unverified Only
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="ml-auto text-[12.5px] font-medium text-brand-primary hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Loading / Error / Empty / Table or Board */}
      {isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-card border border-hairline bg-surface p-8 text-center text-[13px] text-ink-secondary"
        >
          Loading leads pipeline...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-5 flex items-center justify-between gap-4"
        >
          <div>
            <p className="text-[13.5px] font-medium text-[#991b1b]">Failed to load leads</p>
            <p className="text-[12.5px] text-[#991b1b] mt-0.5">{error}</p>
          </div>
          <button
            type="button"
            onClick={fetchLeads}
            className="h-8 px-3 rounded-control border border-[#fecaca] bg-surface text-[12.5px] font-medium text-[#991b1b] hover:bg-subtle"
          >
            Retry
          </button>
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-8 text-center space-y-2">
          <p className="text-[14px] font-medium text-ink-primary">No leads found</p>
          <p className="text-[13px] text-ink-secondary">
            {hasActiveFilters
              ? 'No leads match your current search or filter criteria.'
              : 'Create your first B2B lead to start tracking opportunities.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 h-8 px-3 rounded-control border border-hairline bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="rounded-card border border-hairline bg-surface overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-subtle text-[11.5px] uppercase tracking-[0.04em] text-ink-muted">
                <th className="py-2.5 px-3 font-medium">Lead Title</th>
                <th className="py-2.5 px-3 font-medium">Company</th>
                <th className="py-2.5 px-3 font-medium">Stage</th>
                <th className="py-2.5 px-3 font-medium text-right">Value</th>
                <th className="py-2.5 px-3 font-medium">Source</th>
                <th className="py-2.5 px-3 font-medium">Campaign</th>
                <th className="py-2.5 px-3 font-medium">Assigned To</th>
                <th className="py-2.5 px-3 font-medium">Updated</th>
                <th className="py-2.5 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-[13px]">
              {leads.map((lead) => {
                const leadId = lead._id || lead.id;
                const nextStages = ALLOWED_TRANSITIONS[lead.status] || [];
                return (
                  <tr key={leadId} className="hover:bg-subtle/60">
                    <td className="py-2.5 px-3 font-medium text-ink-primary">
                      <Link to={`/leads/${leadId}`} className="hover:text-brand-primary hover:underline">
                        {lead.title}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3">{renderCompanyCell(lead)}</td>
                    <td className="py-2.5 px-3">
                      <LeadStageBadge status={lead.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-medium text-ink-primary">
                      {formatCurrency(lead.estimatedValue)}
                    </td>
                    <td className="py-2.5 px-3 text-ink-secondary">
                      {SOURCE_LABELS[lead.source] || lead.source}
                    </td>
                    <td className="py-2.5 px-3 text-ink-secondary">
                      {lead.campaignSummary?.name || (lead.campaign ? String(lead.campaign) : 'Unattributed')}
                    </td>
                    <td className="py-2.5 px-3 text-ink-secondary">
                      {lead.assignedToUser?.name || String(lead.assignedTo)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-ink-muted">
                      {formatShortDate(lead.updatedAt)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      {canMutateStage && lead.isVerifiedCompany === false && !lead.isArchived && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkCompanyError('');
                            setLinkTarget(lead);
                          }}
                          className="h-7 px-2.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[12px] font-medium text-[#92400e] hover:bg-[#fef3c7]"
                        >
                          Link/Verify
                        </button>
                      )}
                      {canMutateStage && nextStages.length > 0 && !lead.isArchived ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTransitionError('');
                            setTransitionTarget(lead);
                          }}
                          className="h-7 px-2.5 rounded-control border border-hairline bg-surface text-[12px] font-medium text-brand-primary hover:bg-brand-tint"
                        >
                          Advance Stage
                        </button>
                      ) : (
                        <Link
                          to={`/leads/${leadId}`}
                          className="text-[12px] font-medium text-ink-secondary hover:text-ink-primary"
                        >
                          View
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7 gap-3">
          {LEAD_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.status === stage);
            return (
              <div
                key={stage}
                className="rounded-card border border-hairline bg-subtle/60 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12.5px] font-semibold text-ink-primary">
                    {STAGE_LABELS[stage]}
                  </span>
                  <span className="text-[12px] tabular-nums text-ink-muted">
                    {stageLeads.length}
                  </span>
                </div>

                {stageLeads.length === 0 ? (
                  <p className="text-[12px] text-ink-muted px-1 py-4 text-center">No leads</p>
                ) : (
                  <div className="space-y-2">
                    {stageLeads.map((lead) => {
                      const leadId = lead._id || lead.id;
                      const nextStages = ALLOWED_TRANSITIONS[lead.status] || [];
                      return (
                        <div
                          key={leadId}
                          className="rounded-card border border-hairline bg-surface p-2.5 space-y-1.5"
                        >
                          <Link
                            to={`/leads/${leadId}`}
                            className="block text-[13px] font-medium text-ink-primary hover:text-brand-primary hover:underline"
                          >
                            {lead.title}
                          </Link>
                          <div>{renderCompanyCell(lead)}</div>
                          <div className="flex items-center justify-between text-[12px] text-ink-secondary pt-1">
                            <span className="tabular-nums font-medium text-ink-primary">
                              {formatCurrency(lead.estimatedValue)}
                            </span>
                            <span>{SOURCE_LABELS[lead.source] || lead.source}</span>
                          </div>
                          <div className="flex items-center justify-between text-[11.5px] text-ink-muted">
                            <span className="truncate">
                              {lead.assignedToUser?.name || String(lead.assignedTo)}
                            </span>
                            {canMutateStage && nextStages.length > 0 && !lead.isArchived && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTransitionError('');
                                  setTransitionTarget(lead);
                                }}
                                className="text-brand-primary font-medium hover:underline"
                              >
                                Advance
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && !error && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-secondary">
          <span className="tabular-nums">
            Showing {startIndex}–{endIndex} of {meta.total} leads
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-control border border-hairline bg-surface font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              Prev
            </button>
            <span className="tabular-nums">
              {meta.page} / {meta.totalPages}
            </span>
            <button
              type="button"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              className="h-8 px-3 rounded-control border border-hairline bg-surface font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {isCreateOpen && (
        <CreateLeadModal
          user={user}
          isSubmitting={isCreating}
          error={createError}
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreateLead}
        />
      )}

      {transitionTarget && (
        <LeadTransitionModal
          lead={transitionTarget}
          isSubmitting={isTransitioning}
          error={transitionError}
          onClose={() => setTransitionTarget(null)}
          onConfirm={handleTransitionConfirm}
        />
      )}

      {linkTarget && (
        <LinkVerifyCompanyModal
          lead={linkTarget}
          isSubmitting={isLinkingCompany}
          error={linkCompanyError}
          onClose={() => setLinkTarget(null)}
          onConfirm={handleLinkCompanyConfirm}
        />
      )}
    </div>
  );
}
