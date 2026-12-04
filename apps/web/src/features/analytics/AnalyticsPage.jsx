import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import {
  getAnalyticsActivities,
  getAnalyticsCampaigns,
  getAnalyticsIntent,
  getAnalyticsLeads,
  getAnalyticsOverview,
} from './analyticsApi.js';
import {
  CampaignComparisonChart,
  IntentLevelChart,
  IntentScoreHistogramChart,
  LeadSourceChart,
  LeadStatusChart,
  LeadTrendChart,
} from './AnalyticsCharts.jsx';
import {
  CAMPAIGN_STATUS_LABELS,
  DATE_RANGE_OPTIONS,
  EVENT_TYPE_LABELS,
  getScopeBadgeText,
} from './analyticsConstants.js';

const KPI_ORDER = [
  { key: 'totalLeads', label: 'Total Leads' },
  { key: 'newLeads', label: 'New Leads' },
  { key: 'totalCompanies', label: 'Total Companies' },
  { key: 'highIntentCompanies', label: 'High-Intent Companies' },
  { key: 'activeCampaigns', label: 'Active Campaigns' },
  { key: 'convertedLeads', label: 'Converted Leads' },
];

function SectionSkeleton({ height = 'h-48' }) {
  return (
    <div
      className={`bg-surface border border-hairline rounded-card p-4 ${height} animate-pulse flex flex-col justify-between`}
      aria-busy="true"
    >
      <div className="h-4 w-40 bg-subtle rounded" />
      <div className="h-24 w-full bg-subtle rounded" />
    </div>
  );
}

function SectionError({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="bg-surface border border-red-200 rounded-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div>
        <p className="text-[13px] font-semibold text-red-700">Failed to load analytics section</p>
        <p className="text-[12.5px] text-ink-secondary mt-0.5">{message}</p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="h-8 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle shrink-0"
      >
        Retry
      </button>
    </div>
  );
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function IntentBadge({ level, score }) {
  const styles =
    level === 'high'
      ? 'bg-brand-tint text-brand-primary border-brand-primary/30'
      : level === 'medium'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-subtle text-ink-secondary border-hairline';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-control border text-[11.5px] font-medium tabular-nums ${styles}`}
    >
      <span className="capitalize">{level}</span>
      {score !== undefined && <span>({score})</span>}
    </span>
  );
}

export function AnalyticsPage() {
  const { user } = useAuth();

  const [range, setRange] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [appliedCustom, setAppliedCustom] = useState(null);
  const [dateError, setDateError] = useState('');

  const [activityPage, setActivityPage] = useState(1);
  const [activityEventType, setActivityEventType] = useState('');

  const [overviewState, setOverviewState] = useState({ loading: true, error: '', data: null });
  const [leadsState, setLeadsState] = useState({ loading: true, error: '', data: null });
  const [intentState, setIntentState] = useState({ loading: true, error: '', data: null });
  const [campaignsState, setCampaignsState] = useState({ loading: true, error: '', data: null });
  const [activitiesState, setActivitiesState] = useState({
    loading: true,
    error: '',
    data: null,
  });

  const activeQueryParams = useMemo(() => {
    if (range === 'custom') {
      if (!appliedCustom) return null;
      return {
        range: 'custom',
        startDate: appliedCustom.startDate,
        endDate: appliedCustom.endDate,
      };
    }
    return { range };
  }, [range, appliedCustom]);

  const loadCoreSections = useCallback(async (params) => {
    if (!params) return;

    setOverviewState((s) => ({ ...s, loading: true, error: '' }));
    setLeadsState((s) => ({ ...s, loading: true, error: '' }));
    setIntentState((s) => ({ ...s, loading: true, error: '' }));
    setCampaignsState((s) => ({ ...s, loading: true, error: '' }));

    const [ovRes, ldRes, inRes, cpRes] = await Promise.allSettled([
      getAnalyticsOverview(params),
      getAnalyticsLeads(params),
      getAnalyticsIntent(params),
      getAnalyticsCampaigns(params),
    ]);

    setOverviewState(
      ovRes.status === 'fulfilled'
        ? { loading: false, error: '', data: ovRes.value }
        : { loading: false, error: ovRes.reason?.message || 'Unable to load overview.', data: null }
    );
    setLeadsState(
      ldRes.status === 'fulfilled'
        ? { loading: false, error: '', data: ldRes.value }
        : {
            loading: false,
            error: ldRes.reason?.message || 'Unable to load lead analytics.',
            data: null,
          }
    );
    setIntentState(
      inRes.status === 'fulfilled'
        ? { loading: false, error: '', data: inRes.value }
        : {
            loading: false,
            error: inRes.reason?.message || 'Unable to load intent analytics.',
            data: null,
          }
    );
    setCampaignsState(
      cpRes.status === 'fulfilled'
        ? { loading: false, error: '', data: cpRes.value }
        : {
            loading: false,
            error: cpRes.reason?.message || 'Unable to load campaign analytics.',
            data: null,
          }
    );
  }, []);

  const loadActivities = useCallback(async (params, page, eventType) => {
    if (!params) return;
    setActivitiesState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await getAnalyticsActivities({
        ...params,
        page,
        limit: 10,
        eventType: eventType || undefined,
      });
      setActivitiesState({ loading: false, error: '', data });
    } catch (err) {
      setActivitiesState({
        loading: false,
        error: err?.message || 'Unable to load recent activities.',
        data: null,
      });
    }
  }, []);

  useEffect(() => {
    if (!activeQueryParams) return;
    loadCoreSections(activeQueryParams);
  }, [activeQueryParams, loadCoreSections]);

  useEffect(() => {
    if (!activeQueryParams) return;
    loadActivities(activeQueryParams, activityPage, activityEventType);
  }, [activeQueryParams, activityPage, activityEventType, loadActivities]);

  function handleRangeChange(nextRange) {
    setRange(nextRange);
    setDateError('');
    setActivityPage(1);
    if (nextRange !== 'custom') {
      setAppliedCustom(null);
    }
  }

  function handleApplyCustomRange(e) {
    e.preventDefault();
    if (!customStart || !customEnd) {
      setDateError('Please select both start and end dates.');
      return;
    }
    if (customStart > customEnd) {
      setDateError('Start date must be on or before end date.');
      return;
    }
    const diffDays =
      (new Date(`${customEnd}T00:00:00Z`).getTime() - new Date(`${customStart}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000);
    if (diffDays > 366) {
      setDateError('Custom date range cannot exceed 366 days.');
      return;
    }
    setDateError('');
    setActivityPage(1);
    setAppliedCustom({ startDate: customStart, endDate: customEnd });
  }

  const scopeBadge = getScopeBadgeText(overviewState.data?.scope || { role: user?.role });

  return (
    <div className="space-y-6">
      {/* Header & Date Filter Bar */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-surface border border-hairline rounded-card p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-ink-primary">
              Analytics &amp; Business Intelligence
            </h1>
            {scopeBadge && (
              <span className="px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[11.5px] font-medium text-ink-secondary">
                {scopeBadge}
              </span>
            )}
          </div>
          <p className="text-[13px] text-ink-secondary mt-1">
            Database-backed pipeline, buying intent, campaign attribution, and buyer activity metrics
            (UTC).
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <label htmlFor="analytics-range-select" className="text-[12.5px] font-medium text-ink-secondary">
            Date Range
          </label>
          <select
            id="analytics-range-select"
            value={range}
            onChange={(e) => handleRangeChange(e.target.value)}
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {range === 'custom' && (
            <form onSubmit={handleApplyCustomRange} className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
              <span className="text-[12px] text-ink-muted">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:bg-brand-hover"
              >
                Apply
              </button>
            </form>
          )}
        </div>
      </header>

      {dateError && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-card px-4 py-2.5 text-[13px] text-red-700">
          {dateError}
        </div>
      )}

      {/* A. Overview KPIs */}
      <section aria-labelledby="analytics-overview-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="analytics-overview-heading" className="text-[15px] font-semibold text-ink-primary">
            Overview KPIs
          </h2>
          {overviewState.data?.dateRange?.comparisonReason && (
            <span className="text-[12px] text-ink-muted">
              {overviewState.data.dateRange.comparisonReason}
            </span>
          )}
        </div>

        {overviewState.loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {KPI_ORDER.map((k) => (
              <SectionSkeleton key={k.key} height="h-28" />
            ))}
          </div>
        ) : overviewState.error ? (
          <SectionError
            message={overviewState.error}
            onRetry={() => loadCoreSections(activeQueryParams)}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {KPI_ORDER.map(({ key, label }) => {
              const kpi = overviewState.data?.kpis?.[key];
              const value = kpi?.value ?? 0;
              const delta = kpi?.deltaPercent;
              return (
                <div
                  key={key}
                  title={kpi?.definition || ''}
                  className="bg-surface border border-hairline rounded-card p-4 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[12px] font-medium text-ink-secondary">{label}</span>
                    <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-subtle text-ink-muted shrink-0">
                      {kpi?.isDateFiltered
                        ? kpi.dateField === 'convertedAt'
                          ? 'Converted'
                          : 'Created'
                        : 'Snapshot'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-[24px] font-semibold text-ink-primary tabular-nums">
                      {value.toLocaleString()}
                    </span>
                    {delta !== null && delta !== undefined && (
                      <span
                        className={`text-[12px] font-medium tabular-nums ${
                          delta > 0
                            ? 'text-emerald-700'
                            : delta < 0
                              ? 'text-red-700'
                              : 'text-ink-muted'
                        }`}
                      >
                        {delta > 0 ? `+${delta}%` : `${delta}%`}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-muted line-clamp-2">{kpi?.definition}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* B. Lead Pipeline Analytics */}
      <section aria-labelledby="analytics-leads-heading" className="space-y-3">
        <h2 id="analytics-leads-heading" className="text-[15px] font-semibold text-ink-primary">
          Lead Pipeline Analytics
        </h2>

        {leadsState.loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SectionSkeleton height="h-72" />
            <SectionSkeleton height="h-72" />
            <SectionSkeleton height="h-72" />
          </div>
        ) : leadsState.error ? (
          <SectionError
            message={leadsState.error}
            onRetry={() => loadCoreSections(activeQueryParams)}
          />
        ) : (
          <div className="space-y-4">
            <div className="bg-surface border border-hairline rounded-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold text-ink-primary">
                  Cohort Conversion Rate (Selected Range)
                </p>
                <p className="text-[12px] text-ink-muted mt-0.5">
                  Formula: {leadsState.data?.conversion?.formula}
                </p>
              </div>
              <div className="flex items-baseline gap-4 shrink-0">
                <div className="text-right">
                  <span className="text-[22px] font-semibold text-brand-primary tabular-nums">
                    {leadsState.data?.conversion?.conversionRateInPeriod !== null &&
                    leadsState.data?.conversion?.conversionRateInPeriod !== undefined
                      ? `${leadsState.data.conversion.conversionRateInPeriod}%`
                      : 'N/A'}
                  </span>
                  <p className="text-[11.5px] text-ink-muted tabular-nums">
                    {leadsState.data?.conversion?.convertedLeadsInPeriod ?? 0} of{' '}
                    {leadsState.data?.conversion?.totalLeadsInPeriod ?? 0} created in range
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <LeadStatusChart data={leadsState.data?.byStatus || []} />
              <LeadSourceChart data={leadsState.data?.bySource || []} />
              <LeadTrendChart
                data={leadsState.data?.creationTrend || []}
                granularity={leadsState.data?.dateRange?.granularity || 'day'}
              />
            </div>
          </div>
        )}
      </section>

      {/* C. Intent Analytics */}
      <section aria-labelledby="analytics-intent-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="analytics-intent-heading" className="text-[15px] font-semibold text-ink-primary">
            Buying Intent Analytics
          </h2>
          {!intentState.loading && !intentState.error && intentState.data && (
            <span className="text-[13px] font-medium text-ink-secondary tabular-nums">
              Average Intent Score:{' '}
              <strong className="text-ink-primary">
                {intentState.data.averageIntentScore !== null
                  ? `${intentState.data.averageIntentScore} / 100`
                  : 'N/A'}
              </strong>
            </span>
          )}
        </div>

        {intentState.loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionSkeleton height="h-72" />
            <SectionSkeleton height="h-72" />
          </div>
        ) : intentState.error ? (
          <SectionError
            message={intentState.error}
            onRetry={() => loadCoreSections(activeQueryParams)}
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <IntentLevelChart data={intentState.data?.distributionByLevel || []} />
              <IntentScoreHistogramChart data={intentState.data?.scoreDistribution || []} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-surface border border-hairline rounded-card p-4">
                <h3 className="text-[14px] font-semibold text-ink-primary mb-3">
                  Highest-Intent Companies
                </h3>
                {(intentState.data?.topCompanies || []).length === 0 ? (
                  <p className="text-[13px] text-ink-muted py-6 text-center">
                    No active companies in your scope.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-hairline text-[12px] text-ink-muted">
                          <th className="py-2 pr-3 font-medium">Company</th>
                          <th className="py-2 pr-3 font-medium">Industry</th>
                          <th className="py-2 font-medium text-right">Intent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {intentState.data.topCompanies.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2 pr-3 font-medium text-ink-primary">
                              <Link
                                to={`/companies/${c.id}`}
                                className="text-brand-primary hover:underline"
                              >
                                {c.name}
                              </Link>
                            </td>
                            <td className="py-2 pr-3 text-ink-secondary">{c.industry}</td>
                            <td className="py-2 text-right">
                              <IntentBadge level={c.intentLevel} score={c.intentScore} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-surface border border-hairline rounded-card p-4">
                <h3 className="text-[14px] font-semibold text-ink-primary mb-3">
                  Activity Contributions in Range
                </h3>
                {(intentState.data?.activityContribution || []).every((a) => a.count === 0) ? (
                  <p className="text-[13px] text-ink-muted py-6 text-center">
                    No buyer activity events recorded in the selected date range.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-hairline text-[12px] text-ink-muted">
                          <th className="py-2 pr-3 font-medium">Event Type</th>
                          <th className="py-2 pr-3 font-medium text-right">Events</th>
                          <th className="py-2 font-medium text-right">Intent Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline tabular-nums">
                        {intentState.data.activityContribution.map((row) => (
                          <tr key={row.eventType}>
                            <td className="py-2 pr-3 text-ink-primary">
                              {EVENT_TYPE_LABELS[row.eventType] || row.eventType}
                            </td>
                            <td className="py-2 pr-3 text-right text-ink-secondary">{row.count}</td>
                            <td className="py-2 text-right font-medium text-brand-primary">
                              +{row.totalPointsAwarded}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* D. Campaign Analytics */}
      <section aria-labelledby="analytics-campaigns-heading" className="space-y-3">
        <h2 id="analytics-campaigns-heading" className="text-[15px] font-semibold text-ink-primary">
          Campaign Performance &amp; Attribution
        </h2>

        {campaignsState.loading ? (
          <SectionSkeleton height="h-72" />
        ) : campaignsState.error ? (
          <SectionError
            message={campaignsState.error}
            onRetry={() => loadCoreSections(activeQueryParams)}
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-surface border border-hairline rounded-card p-3.5">
                <p className="text-[12px] text-ink-secondary">Targeted Companies (Current Snapshot)</p>
                <p className="text-[20px] font-semibold text-ink-primary tabular-nums mt-1">
                  {campaignsState.data?.summary?.targetedCompanies ?? 0}
                </p>
              </div>
              <div className="bg-surface border border-hairline rounded-card p-3.5">
                <p className="text-[12px] text-ink-secondary">Attributed Leads (Created in Range)</p>
                <p className="text-[20px] font-semibold text-ink-primary tabular-nums mt-1">
                  {campaignsState.data?.summary?.attributedLeads ?? 0}
                </p>
              </div>
              <div className="bg-surface border border-hairline rounded-card p-3.5">
                <p className="text-[12px] text-ink-secondary">Converted Attributed Leads (Created in Range)</p>
                <p className="text-[20px] font-semibold text-brand-primary tabular-nums mt-1">
                  {campaignsState.data?.summary?.convertedAttributedLeads ?? 0}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(campaignsState.data?.byLifecycleStatus || []).map((item) => (
                <span
                  key={item.status}
                  className="px-2.5 py-1 rounded-control border border-hairline bg-surface text-[12px] text-ink-secondary tabular-nums"
                >
                  {CAMPAIGN_STATUS_LABELS[item.status] || item.status}:{' '}
                  <strong className="text-ink-primary">{item.count}</strong>
                </span>
              ))}
            </div>

            <CampaignComparisonChart data={campaignsState.data?.campaigns || []} />

            {(campaignsState.data?.campaigns || []).length > 0 && (
              <div className="bg-surface border border-hairline rounded-card p-4 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-hairline text-[12px] text-ink-muted">
                      <th className="py-2 pr-3 font-medium">Campaign</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium text-right">Targeted Companies</th>
                      <th className="py-2 pr-3 font-medium text-right">Attributed Leads</th>
                      <th className="py-2 font-medium text-right">Converted Leads</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline tabular-nums">
                    {campaignsState.data.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2 pr-3 font-medium">
                          <Link
                            to={`/campaigns/${c.id}`}
                            className="text-brand-primary hover:underline"
                          >
                            {c.name}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 capitalize text-ink-secondary">{c.status}</td>
                        <td className="py-2 pr-3 text-right">{c.targetedCompanies}</td>
                        <td className="py-2 pr-3 text-right">{c.attributedLeads}</td>
                        <td className="py-2 text-right font-medium text-brand-primary">
                          {c.convertedAttributedLeads}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* E. Recent Activity Feed */}
      <section aria-labelledby="analytics-activities-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 id="analytics-activities-heading" className="text-[15px] font-semibold text-ink-primary">
            Recent Prospect Activity
          </h2>
          <div className="flex items-center gap-2">
            <label htmlFor="activity-event-filter" className="text-[12px] text-ink-secondary">
              Event Type
            </label>
            <select
              id="activity-event-filter"
              value={activityEventType}
              onChange={(e) => {
                setActivityEventType(e.target.value);
                setActivityPage(1);
              }}
              className="h-8 px-2.5 rounded-control border border-strong bg-surface text-[12.5px] text-ink-primary"
            >
              <option value="">All Events</option>
              {Object.entries(EVENT_TYPE_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activitiesState.loading ? (
          <SectionSkeleton height="h-56" />
        ) : activitiesState.error ? (
          <SectionError
            message={activitiesState.error}
            onRetry={() => loadActivities(activeQueryParams, activityPage, activityEventType)}
          />
        ) : (activitiesState.data?.items || []).length === 0 ? (
          <div className="bg-surface border border-hairline rounded-card p-6 text-center text-[13px] text-ink-muted">
            No prospect activities recorded for the selected filters.
          </div>
        ) : (
          <div className="bg-surface border border-hairline rounded-card p-4 space-y-3">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-hairline text-[12px] text-ink-muted">
                    <th className="py-2 pr-3 font-medium">Event Type</th>
                    <th className="py-2 pr-3 font-medium">Company</th>
                    <th className="py-2 pr-3 font-medium text-right">Intent Points</th>
                    <th className="py-2 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {activitiesState.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 font-medium text-ink-primary">
                        {EVENT_TYPE_LABELS[item.eventType] || item.eventType}
                      </td>
                      <td className="py-2 pr-3">
                        <Link
                          to={`/companies/${item.company.id}`}
                          className="text-brand-primary hover:underline"
                        >
                          {item.company.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums font-medium text-brand-primary">
                        +{item.pointsAwarded}
                      </td>
                      <td className="py-2 text-right tabular-nums text-ink-secondary">
                        {formatDateTime(item.occurredAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-hairline text-[12.5px] text-ink-secondary">
              <span className="tabular-nums">
                Page {activitiesState.data.meta.page} of {activitiesState.data.meta.totalPages} (
                {activitiesState.data.meta.total} events)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activitiesState.data.meta.page <= 1}
                  onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-3 rounded-control border border-strong bg-surface text-ink-primary hover:bg-subtle disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={activitiesState.data.meta.page >= activitiesState.data.meta.totalPages}
                  onClick={() => setActivityPage((p) => p + 1)}
                  className="h-8 px-3 rounded-control border border-strong bg-surface text-ink-primary hover:bg-subtle disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
