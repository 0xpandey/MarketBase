import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES, canAccessRoles } from '../auth/roles.js';
import { CampaignFormModal } from './CampaignFormModal.jsx';
import {
  ALLOWED_CAMPAIGN_TRANSITIONS,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_CHANNEL_LABELS,
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_STYLES,
  CAMPAIGN_TRANSITION_LABELS,
  formatShortDate,
} from './campaignConstants.js';
import { listCampaigns, transitionCampaignStatus } from './campaignsApi.js';

export function CampaignsPage() {
  const { user } = useAuth();
  const canManage = canAccessRoles(user?.role, [
    USER_ROLES.ADMIN,
    USER_ROLES.MARKETING_MANAGER,
  ]);

  const [campaigns, setCampaigns] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [page, setPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [transitioningId, setTransitioningId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCampaigns = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listCampaigns({
        page,
        limit: 20,
        status: statusFilter || undefined,
        channel: channelFilter || undefined,
        search: debouncedSearch || undefined,
      });
      setCampaigns(res.campaigns);
      setMeta(res.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load campaigns.');
    } finally {
      setIsLoading(false);
    }
  }, [page, statusFilter, channelFilter, debouncedSearch]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  }

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setChannelFilter('');
    setPage(1);
  }

  async function handleStatusTransition(campaignId, nextStatus) {
    setTransitioningId(campaignId);
    setError(null);
    try {
      await transitionCampaignStatus(campaignId, nextStatus);
      showToast(`Campaign status updated to ${CAMPAIGN_STATUS_LABELS[nextStatus]}.`);
      await fetchCampaigns();
    } catch (err) {
      setError(err?.message || 'Unable to update campaign status.');
    } finally {
      setTransitioningId(null);
    }
  }

  const hasActiveFilters = Boolean(debouncedSearch || statusFilter || channelFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Campaigns
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Plan ABM campaigns, target account cohorts, and track manual lead attribution.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditingCampaign(null);
              setIsFormOpen(true);
            }}
            className="h-9 px-4 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover shrink-0"
          >
            + New Campaign
          </button>
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {toast}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#991b1b]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchCampaigns}
            className="px-3 py-1 rounded-control border border-[#fecaca] bg-surface text-[12px] font-medium hover:bg-[#fee2e2]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-card border border-hairline bg-surface p-3 flex flex-col md:flex-row md:items-center gap-3">
        <input
          type="search"
          aria-label="Search campaigns"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search campaign name..."
          className="flex-1 h-9 px-3 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            <option value="">All Statuses</option>
            {CAMPAIGN_STATUSES.map((status) => (
              <option key={status} value={status}>
                {CAMPAIGN_STATUS_LABELS[status]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by channel"
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            <option value="">All Channels</option>
            {CAMPAIGN_CHANNELS.map((channel) => (
              <option key={channel} value={channel}>
                {CAMPAIGN_CHANNEL_LABELS[channel]}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-3 rounded-control border border-border-strong bg-surface text-[13px] font-medium text-ink-secondary hover:bg-subtle"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-card border border-hairline bg-surface overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-2.5" aria-label="Loading campaigns">
            {[1, 2, 3, 4, 5].map((row) => (
              <div key={row} className="h-11 rounded-control bg-subtle animate-pulse" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <p className="text-[14px] font-medium text-ink-primary">
              {hasActiveFilters
                ? 'No campaigns match your current filters.'
                : 'No campaigns created yet.'}
            </p>
            <p className="text-[13px] text-ink-muted">
              {hasActiveFilters
                ? 'Try clearing your search or status/channel filters.'
                : 'Create your first ABM campaign to target accounts and track attribution.'}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-9 px-4 rounded-card border border-border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                Reset filters
              </button>
            ) : (
              canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaign(null);
                    setIsFormOpen(true);
                  }}
                  className="h-9 px-4 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
                >
                  + New Campaign
                </button>
              )
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-10 bg-subtle border-b border-hairline text-[12px] uppercase tracking-[0.04em] font-medium text-ink-secondary">
                  <th scope="col" className="px-4">Campaign</th>
                  <th scope="col" className="px-4">Channel</th>
                  <th scope="col" className="px-4">Status</th>
                  <th scope="col" className="px-4 text-right">Targets</th>
                  <th scope="col" className="px-4 text-right">Attributed Leads</th>
                  <th scope="col" className="px-4 text-right">Converted</th>
                  <th scope="col" className="px-4 text-right">Schedule</th>
                  <th scope="col" className="px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[14px]">
                {campaigns.map((campaign) => {
                  const id = campaign.id || String(campaign._id);
                  const allowedNext = ALLOWED_CAMPAIGN_TRANSITIONS[campaign.status] || [];
                  const primaryTransition = allowedNext.find((s) => s !== 'archived');

                  return (
                    <tr key={id} className="h-12 hover:bg-subtle transition-colors">
                      <td className="px-4 font-medium text-ink-primary">
                        <Link
                          to={`/campaigns/${id}`}
                          className="text-brand-primary hover:underline"
                        >
                          {campaign.name}
                        </Link>
                      </td>
                      <td className="px-4 text-ink-secondary">
                        {CAMPAIGN_CHANNEL_LABELS[campaign.channel] || campaign.channel}
                      </td>
                      <td className="px-4">
                        <span
                          className={[
                            'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                            CAMPAIGN_STATUS_STYLES[campaign.status] || CAMPAIGN_STATUS_STYLES.draft,
                          ].join(' ')}
                        >
                          {CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status}
                        </span>
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-primary">
                        {campaign.summaryStats?.targetCompanies ?? 0}
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-primary">
                        {campaign.summaryStats?.attributedLeads ?? 0}
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-primary">
                        {campaign.summaryStats?.convertedLeads ?? 0}
                      </td>
                      <td className="px-4 text-right tabular-nums text-[13px] text-ink-secondary">
                        {campaign.startDate || campaign.endDate
                          ? `${formatShortDate(campaign.startDate)} – ${formatShortDate(campaign.endDate)}`
                          : '—'}
                      </td>
                      <td className="px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/campaigns/${id}`}
                            className="text-[12.5px] font-medium text-brand-primary hover:underline"
                          >
                            View
                          </Link>
                          {canManage && primaryTransition && (
                            <button
                              type="button"
                              disabled={transitioningId === id}
                              onClick={() => handleStatusTransition(id, primaryTransition)}
                              className="px-2 py-1 rounded-control border border-border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
                            >
                              {CAMPAIGN_TRANSITION_LABELS[primaryTransition] || primaryTransition}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!isLoading && meta.total > 0 && (
          <div className="px-4 py-3 border-t border-hairline flex items-center justify-between text-[13px] text-ink-secondary">
            <span className="tabular-nums">
              Showing {(meta.page - 1) * meta.limit + 1}–
              {Math.min(meta.page * meta.limit, meta.total)} of {meta.total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 rounded-control border border-border-strong bg-surface text-[12.5px] font-medium disabled:opacity-50"
              >
                Prev
              </button>
              <span className="tabular-nums text-[12.5px]">
                Page {meta.page} of {meta.totalPages}
              </span>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-3 rounded-control border border-border-strong bg-surface text-[12.5px] font-medium disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <CampaignFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        initialCampaign={editingCampaign}
        onSaved={() => {
          showToast(editingCampaign ? 'Campaign updated.' : 'Campaign created.');
          fetchCampaigns();
        }}
      />
    </div>
  );
}
