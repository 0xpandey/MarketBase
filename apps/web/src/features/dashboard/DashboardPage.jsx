import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getAnalyticsActivities,
  getAnalyticsLeads,
  getAnalyticsOverview,
} from '../analytics/analyticsApi.js';
import { EVENT_TYPE_LABELS, getScopeBadgeText } from '../analytics/analyticsConstants.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { SALES_TASK_ROLES, USER_ROLES, canAccessRoles } from '../auth/roles.js';
import { CAMPAIGN_CHANNEL_LABELS, CAMPAIGN_STATUS_LABELS, CAMPAIGN_STATUS_STYLES } from '../campaigns/campaignConstants.js';
import { listCampaigns } from '../campaigns/campaignsApi.js';
import { listCompanies } from '../companies/companiesApi.js';
import { INTENT_LEVEL_STYLES, formatShortDate } from '../companies/companyConstants.js';
import { STAGE_BADGE_CLASSES, STAGE_LABELS } from '../leads/leadConstants.js';
import { useNotifications } from '../notifications/NotificationContext.jsx';
import {
  PRIORITY_BADGE_CLASSES,
  PRIORITY_LABELS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  formatDueDate,
} from '../tasks/taskConstants.js';
import { completeTask, listTasks } from '../tasks/tasksApi.js';

const TIMEFRAME_OPTIONS = Object.freeze([
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
]);

function formatSignalTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PanelError({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="rounded-control border border-[#fecaca] bg-[#fef2f2] p-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#991b1b]"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="h-7 px-2.5 rounded-control border border-[#fecaca] bg-surface text-[12px] font-medium text-[#991b1b] hover:bg-[#fee2e2]"
      >
        Retry
      </button>
    </div>
  );
}

function ListSkeleton({ rows = 3 }) {
  return (
    <div role="status" aria-label="Loading section" className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-12 rounded-control bg-subtle" />
      ))}
    </div>
  );
}

/**
 * Operational MarketPulse CRM Dashboard (`/dashboard`) wired to real backend APIs
 * with strict RBAC/ownership scoping and no fabricated metrics.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const { syncVersion } = useNotifications();
  const canViewTasks = canAccessRoles(user?.role, SALES_TASK_ROLES);
  const isMarketingManager = user?.role === USER_ROLES.MARKETING_MANAGER;

  const [range, setRange] = useState('30d');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyTaskId, setBusyTaskId] = useState('');

  const [overviewState, setOverviewState] = useState({ loading: true, error: '', data: null });
  const [accountsState, setAccountsState] = useState({ loading: true, error: '', items: [] });
  const [pipelineState, setPipelineState] = useState({ loading: true, error: '', byStatus: [] });
  const [signalsState, setSignalsState] = useState({ loading: true, error: '', items: [] });
  const [tasksState, setTasksState] = useState({
    loading: true,
    error: '',
    items: [],
    urgentTotal: 0,
  });
  const [campaignsState, setCampaignsState] = useState({
    loading: false,
    error: '',
    items: [],
  });

  const loadOverviewAndPipeline = useCallback(async () => {
    setOverviewState((s) => ({ ...s, loading: true, error: '' }));
    setPipelineState((s) => ({ ...s, loading: true, error: '' }));
    setSignalsState((s) => ({ ...s, loading: true, error: '' }));

    const [ovRes, ldRes, actRes] = await Promise.allSettled([
      getAnalyticsOverview({ range }),
      getAnalyticsLeads({ range }),
      getAnalyticsActivities({ range, page: 1, limit: 6 }),
    ]);

    setOverviewState(
      ovRes.status === 'fulfilled'
        ? { loading: false, error: '', data: ovRes.value }
        : {
            loading: false,
            error: ovRes.reason?.message || 'Unable to load dashboard KPIs.',
            data: null,
          }
    );

    setPipelineState(
      ldRes.status === 'fulfilled'
        ? { loading: false, error: '', byStatus: ldRes.value?.byStatus || [] }
        : {
            loading: false,
            error: ldRes.reason?.message || 'Unable to load pipeline snapshot.',
            byStatus: [],
          }
    );

    setSignalsState(
      actRes.status === 'fulfilled'
        ? { loading: false, error: '', items: actRes.value?.items || [] }
        : {
            loading: false,
            error: actRes.reason?.message || 'Unable to load recent buyer signals.',
            items: [],
          }
    );
  }, [range]);

  const loadHighIntentAccounts = useCallback(async () => {
    setAccountsState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const res = await listCompanies({ minIntent: 70, sort: '-intentScore', limit: 6 });
      setAccountsState({ loading: false, error: '', items: res.companies || [] });
    } catch (err) {
      setAccountsState({
        loading: false,
        error: err?.message || 'Unable to load high-intent accounts.',
        items: [],
      });
    }
  }, []);

  const loadPriorityTasks = useCallback(async () => {
    if (!canViewTasks) {
      setTasksState({ loading: false, error: '', items: [], urgentTotal: 0 });
      return;
    }
    setTasksState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const [overdueRes, dueSoonRes] = await Promise.all([
        listTasks({ overdue: true, sort: 'dueDate', limit: 4 }),
        listTasks({ dueSoon: true, sort: 'dueDate', limit: 4 }),
      ]);
      const combined = [...(overdueRes.tasks || []), ...(dueSoonRes.tasks || [])].slice(0, 6);
      const urgentTotal = (overdueRes.meta?.total ?? 0) + (dueSoonRes.meta?.total ?? 0);
      setTasksState({ loading: false, error: '', items: combined, urgentTotal });
    } catch (err) {
      setTasksState({
        loading: false,
        error: err?.message || 'Unable to load priority tasks.',
        items: [],
        urgentTotal: 0,
      });
    }
  }, [canViewTasks]);

  const loadActiveCampaigns = useCallback(async () => {
    if (!isMarketingManager) {
      setCampaignsState({ loading: false, error: '', items: [] });
      return;
    }
    setCampaignsState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const res = await listCampaigns({ status: 'active', limit: 5 });
      setCampaignsState({ loading: false, error: '', items: res.campaigns || [] });
    } catch (err) {
      setCampaignsState({
        loading: false,
        error: err?.message || 'Unable to load active campaigns.',
        items: [],
      });
    }
  }, [isMarketingManager]);

  useEffect(() => {
    loadOverviewAndPipeline();
  }, [loadOverviewAndPipeline, syncVersion]);

  useEffect(() => {
    loadHighIntentAccounts();
    loadPriorityTasks();
    loadActiveCampaigns();
  }, [loadHighIntentAccounts, loadPriorityTasks, loadActiveCampaigns, syncVersion]);

  async function handleCompleteTask(taskId) {
    setBusyTaskId(taskId);
    setActionError('');
    setActionMessage('');
    try {
      await completeTask(taskId);
      setActionMessage('Task marked as completed.');
      await loadPriorityTasks();
    } catch (err) {
      setActionError(err?.message || 'Unable to complete task.');
    } finally {
      setBusyTaskId('');
    }
  }

  const kpis = overviewState.data?.kpis;
  const scopeText = getScopeBadgeText(overviewState.data?.scope);
  const totalPipelineLeads = pipelineState.byStatus.reduce((sum, item) => sum + (item.count || 0), 0);

  const kpiCards = [
    {
      label: 'High-Intent Accounts',
      value: kpis?.highIntentCompanies?.value ?? 0,
      hint: 'Score 70–100',
      to: '/companies',
    },
    {
      label: 'Active Leads',
      value: kpis?.totalLeads?.value ?? 0,
      hint: `${kpis?.newLeads?.value ?? 0} new in range`,
      to: '/leads',
    },
    {
      label: 'Converted Leads',
      value: kpis?.convertedLeads?.value ?? 0,
      hint: `In selected ${range} window`,
      to: '/leads',
    },
    {
      label: 'Active Campaigns',
      value: kpis?.activeCampaigns?.value ?? 0,
      hint: 'Platform-wide active',
      to: '/campaigns',
    },
    canViewTasks
      ? {
          label: 'Urgent Tasks',
          value: tasksState.urgentTotal,
          hint: 'Overdue + due within 24h',
          to: '/tasks',
          loading: tasksState.loading,
        }
      : {
          label: 'Tracked Companies',
          value: kpis?.totalCompanies?.value ?? 0,
          hint: 'Non-archived accounts',
          to: '/companies',
        },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Dashboard
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            {scopeText || 'Role-scoped revenue intelligence and daily priorities.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Dashboard timeframe"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          >
            {TIMEFRAME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <Link
            to={isMarketingManager ? '/campaigns' : '/leads'}
            className="inline-flex items-center justify-center h-9 px-3.5 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
          >
            {isMarketingManager ? 'Manage Campaigns' : 'Open Leads Pipeline'}
          </Link>
        </div>
      </div>

      {actionMessage && (
        <div
          role="status"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {actionMessage}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-[13px] text-[#991b1b]"
        >
          {actionError}
        </div>
      )}

      {/* 5 KPI Cards */}
      {overviewState.error ? (
        <PanelError message={overviewState.error} onRetry={loadOverviewAndPipeline} />
      ) : (
        <section aria-label="Dashboard KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {kpiCards.map((card) => {
            const isCardLoading = card.loading !== undefined ? card.loading : overviewState.loading;
            return (
              <Link
                key={card.label}
                to={card.to}
                className="bg-surface border border-hairline rounded-card p-4 hover:border-brand-primary/50 transition-colors"
              >
                <p className="text-[12px] font-medium text-ink-secondary">{card.label}</p>
                {isCardLoading ? (
                  <div className="mt-2 h-8 w-16 rounded bg-subtle animate-pulse" />
                ) : (
                  <p className="mt-1.5 text-[24px] leading-[32px] font-semibold tracking-[-0.02em] text-ink-primary tabular-nums">
                    {card.value}
                  </p>
                )}
                <p className="mt-1 text-[11.5px] text-ink-muted">{card.hint}</p>
              </Link>
            );
          })}
        </section>
      )}

      {/* Asymmetric 2-Column Operational Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column (60% / 7 cols): High-Intent Accounts & Pipeline Snapshot */}
        <div className="lg:col-span-7 space-y-4">
          {/* High-Intent Accounts */}
          <section className="bg-surface border border-hairline rounded-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  High-Intent Accounts to Contact
                </h2>
                <p className="text-[12px] text-ink-muted">
                  Active accounts with buying intent score 70+
                </p>
              </div>
              <Link
                to="/companies"
                className="text-[12.5px] font-medium text-brand-primary hover:underline"
              >
                View all →
              </Link>
            </div>

            {accountsState.loading ? (
              <ListSkeleton rows={4} />
            ) : accountsState.error ? (
              <PanelError message={accountsState.error} onRetry={loadHighIntentAccounts} />
            ) : accountsState.items.length === 0 ? (
              <div className="rounded-control border border-hairline bg-subtle p-4 text-[13px] text-ink-secondary">
                No high-intent accounts yet.{' '}
                <Link to="/companies" className="font-medium text-brand-primary hover:underline">
                  Browse companies
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {accountsState.items.map((company) => {
                  const companyId = company._id || company.id;
                  const score = Number(company.intentScore ?? 0);
                  const style = INTENT_LEVEL_STYLES[company.intentLevel] || INTENT_LEVEL_STYLES.high;
                  return (
                    <li
                      key={companyId}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/companies/${companyId}`}
                          className="text-[13.5px] font-semibold text-ink-primary hover:text-brand-primary hover:underline truncate block"
                        >
                          {company.name}
                        </Link>
                        <p className="text-[12px] text-ink-secondary">
                          {company.industry} · {company.country} · Last activity:{' '}
                          <span className="tabular-nums">{formatShortDate(company.lastActivityAt)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="w-24">
                          <div className="flex items-center justify-between text-[12px] font-semibold tabular-nums text-ink-primary">
                            <span>{score}/100</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-hairline overflow-hidden">
                            <div
                              className={`h-full ${style.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                            />
                          </div>
                        </div>
                        <Link
                          to={`/companies/${companyId}`}
                          className="h-7 px-2.5 inline-flex items-center rounded-control border border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle"
                        >
                          Open
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Pipeline Snapshot */}
          <section className="bg-surface border border-hairline rounded-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">Pipeline Snapshot</h2>
                <p className="text-[12px] text-ink-muted">
                  Current lead distribution across all 7 canonical stages
                </p>
              </div>
              <Link
                to="/leads"
                className="text-[12.5px] font-medium text-brand-primary hover:underline"
              >
                Open pipeline →
              </Link>
            </div>

            {pipelineState.loading ? (
              <ListSkeleton rows={2} />
            ) : pipelineState.error ? (
              <PanelError message={pipelineState.error} onRetry={loadOverviewAndPipeline} />
            ) : totalPipelineLeads === 0 ? (
              <div className="rounded-control border border-hairline bg-subtle p-4 text-[13px] text-ink-secondary">
                No leads recorded in your scope yet.{' '}
                <Link to="/leads" className="font-medium text-brand-primary hover:underline">
                  Create or view leads
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {pipelineState.byStatus.map((row) => (
                  <Link
                    key={row.status}
                    to="/leads"
                    className="rounded-control border border-hairline bg-subtle/50 p-2.5 hover:border-brand-primary/50 transition-colors"
                  >
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-control border text-[11px] font-medium ${
                        STAGE_BADGE_CLASSES[row.status] || STAGE_BADGE_CLASSES.new
                      }`}
                    >
                      {STAGE_LABELS[row.status] || row.status}
                    </span>
                    <p className="mt-1.5 text-[18px] font-semibold text-ink-primary tabular-nums">
                      {row.count}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (40% / 5 cols): Priority Tasks (or Active Campaigns for Marketing) & Recent Signals */}
        <div className="lg:col-span-5 space-y-4">
          {canViewTasks ? (
            <section className="bg-surface border border-hairline rounded-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">Priority Tasks</h2>
                  <p className="text-[12px] text-ink-muted">Overdue &amp; due within 24 hours</p>
                </div>
                <Link
                  to="/tasks"
                  className="text-[12.5px] font-medium text-brand-primary hover:underline"
                >
                  All tasks →
                </Link>
              </div>

              {tasksState.loading ? (
                <ListSkeleton rows={3} />
              ) : tasksState.error ? (
                <PanelError message={tasksState.error} onRetry={loadPriorityTasks} />
              ) : tasksState.items.length === 0 ? (
                <div className="rounded-control border border-hairline bg-subtle p-4 text-[13px] text-ink-secondary">
                  You&apos;re caught up — no overdue or due-soon tasks.{' '}
                  <Link to="/tasks" className="font-medium text-brand-primary hover:underline">
                    View task queue
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-hairline">
                  {tasksState.items.map((task) => {
                    const taskId = task._id || task.id;
                    return (
                      <li key={taskId} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-[13px] font-medium text-ink-primary">{task.title}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-control border text-[11px] font-medium ${
                                PRIORITY_BADGE_CLASSES[task.priority] || PRIORITY_BADGE_CLASSES.medium
                              }`}
                            >
                              {PRIORITY_LABELS[task.priority] || task.priority}
                            </span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-control border text-[11px] font-medium ${
                                STATUS_BADGE_CLASSES[task.status] || STATUS_BADGE_CLASSES.pending
                              }`}
                            >
                              {STATUS_LABELS[task.status] || task.status}
                            </span>
                            {task.isOverdue && (
                              <span className="text-[11px] font-semibold text-[#991b1b]">
                                Overdue
                              </span>
                            )}
                            {task.isDueSoon && !task.isOverdue && (
                              <span className="text-[11px] font-semibold text-[#92400e]">
                                Due Soon
                              </span>
                            )}
                          </div>
                          <p className="text-[11.5px] text-ink-muted tabular-nums">
                            Due: {formatDueDate(task.dueDate)}
                            {task.companySummary?.name && (
                              <>
                                {' · '}
                                <Link
                                  to={`/companies/${task.companySummary._id || task.company}`}
                                  className="text-brand-primary hover:underline"
                                >
                                  {task.companySummary.name}
                                </Link>
                              </>
                            )}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busyTaskId === taskId}
                          onClick={() => handleCompleteTask(taskId)}
                          className="h-7 px-2.5 rounded-control border border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50 shrink-0"
                        >
                          {busyTaskId === taskId ? 'Saving...' : 'Complete'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : (
            <section className="bg-surface border border-hairline rounded-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">
                    Active ABM Campaigns
                  </h2>
                  <p className="text-[12px] text-ink-muted">
                    Currently running account-based campaigns
                  </p>
                </div>
                <Link
                  to="/campaigns"
                  className="text-[12.5px] font-medium text-brand-primary hover:underline"
                >
                  All campaigns →
                </Link>
              </div>

              {campaignsState.loading ? (
                <ListSkeleton rows={3} />
              ) : campaignsState.error ? (
                <PanelError message={campaignsState.error} onRetry={loadActiveCampaigns} />
              ) : campaignsState.items.length === 0 ? (
                <div className="rounded-control border border-hairline bg-subtle p-4 text-[13px] text-ink-secondary">
                  No active campaigns right now.{' '}
                  <Link to="/campaigns" className="font-medium text-brand-primary hover:underline">
                    Create or activate a campaign
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-hairline">
                  {campaignsState.items.map((campaign) => {
                    const campaignId = campaign._id || campaign.id;
                    return (
                      <li key={campaignId} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/campaigns/${campaignId}`}
                            className="text-[13px] font-semibold text-ink-primary hover:text-brand-primary hover:underline truncate block"
                          >
                            {campaign.name}
                          </Link>
                          <p className="text-[12px] text-ink-secondary">
                            {CAMPAIGN_CHANNEL_LABELS[campaign.channel] || campaign.channel}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-control border text-[11px] font-medium ${
                            CAMPAIGN_STATUS_STYLES[campaign.status] || CAMPAIGN_STATUS_STYLES.active
                          }`}
                        >
                          {CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Recent Signals */}
          <section className="bg-surface border border-hairline rounded-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">Recent Signals</h2>
                <p className="text-[12px] text-ink-muted">Latest tracked ERP buyer activity</p>
              </div>
              <Link
                to="/analytics"
                className="text-[12.5px] font-medium text-brand-primary hover:underline"
              >
                Analytics →
              </Link>
            </div>

            {signalsState.loading ? (
              <ListSkeleton rows={4} />
            ) : signalsState.error ? (
              <PanelError message={signalsState.error} onRetry={loadOverviewAndPipeline} />
            ) : signalsState.items.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-2">
                No recent buyer signals recorded in this timeframe.
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {signalsState.items.map((signal) => (
                  <li key={signal.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/companies/${signal.company.id}`}
                        className="text-[13px] font-medium text-ink-primary hover:text-brand-primary hover:underline truncate block"
                      >
                        {signal.company.name}
                      </Link>
                      <p className="text-[12px] text-ink-secondary">
                        {EVENT_TYPE_LABELS[signal.eventType] || signal.eventType} ·{' '}
                        <span className="tabular-nums">{formatSignalTime(signal.occurredAt)}</span>
                      </p>
                    </div>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-control border border-[#a7f3d0] bg-[#ecfdf5] text-[11px] font-medium tabular-nums text-[#065f46] shrink-0">
                      +{signal.pointsAwarded} pts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
