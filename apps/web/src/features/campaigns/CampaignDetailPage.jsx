import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES, canAccessRoles } from '../auth/roles.js';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import {
  COMPANY_SIZE_LABELS,
  INTENT_LEVEL_LABELS,
  formatCurrency,
} from '../companies/companyConstants.js';
import {
  LEAD_STAGES,
  SOURCE_LABELS,
  STAGE_BADGE_CLASSES,
  STAGE_LABELS,
} from '../leads/leadConstants.js';
import { listLeads } from '../leads/leadsApi.js';
import { AttributeLeadModal } from './AttributeLeadModal.jsx';
import { CampaignFormModal } from './CampaignFormModal.jsx';
import {
  ALLOWED_CAMPAIGN_TRANSITIONS,
  CAMPAIGN_CHANNEL_LABELS,
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_STYLES,
  CAMPAIGN_TRANSITION_LABELS,
  ENROLLMENT_STATUSES,
  ENROLLMENT_STATUS_LABELS,
  ENROLLMENT_STATUS_STYLES,
  formatShortDate,
} from './campaignConstants.js';
import {
  attributeLeadCampaign,
  enrollCampaignAccounts,
  getCampaign,
  listCampaignAccounts,
  removeCampaignAccount,
  transitionCampaignStatus,
  updateCampaignAccountStatus,
} from './campaignsApi.js';

export function CampaignDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();

  const canManage = canAccessRoles(user?.role, [
    USER_ROLES.ADMIN,
    USER_ROLES.MARKETING_MANAGER,
  ]);
  const canAttributeLeads = canAccessRoles(user?.role, [
    USER_ROLES.ADMIN,
    USER_ROLES.SALES_MANAGER,
    USER_ROLES.MARKETING_MANAGER,
  ]);

  const [campaign, setCampaign] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [attributedLeads, setAttributedLeads] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  const [enrollmentFilter, setEnrollmentFilter] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isAttributeOpen, setIsAttributeOpen] = useState(false);

  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  }

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [detailRes, accountsRes, leadsRes] = await Promise.all([
        getCampaign(id),
        listCampaignAccounts(id, {
          enrollmentStatus: enrollmentFilter || undefined,
          limit: 50,
        }),
        listLeads({ campaign: id, limit: 50 }),
      ]);
      setCampaign(detailRes.campaign);
      setMetrics(detailRes.metrics);
      setAccounts(accountsRes.accounts);
      setAttributedLeads(leadsRes.leads);
    } catch (err) {
      setError(err?.message || 'Unable to load campaign details.');
    } finally {
      setIsLoading(false);
    }
  }, [id, enrollmentFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleStatusTransition(nextStatus) {
    setIsTransitioning(true);
    setActionError(null);
    try {
      await transitionCampaignStatus(id, nextStatus);
      showToast(`Campaign status updated to ${CAMPAIGN_STATUS_LABELS[nextStatus]}.`);
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to change campaign status.');
    } finally {
      setIsTransitioning(false);
    }
  }

  async function handleEnrollByCriteria() {
    setIsEnrolling(true);
    setActionError(null);
    try {
      const result = await enrollCampaignAccounts(id, { applyCriteria: true });
      showToast(
        `Enrolled ${result?.enrolledCount ?? 0} companies (${result?.skippedCount ?? 0} already enrolled).`
      );
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to enroll matching accounts.');
    } finally {
      setIsEnrolling(false);
    }
  }

  async function handleEnrollManualCompany() {
    if (!selectedCompanyId) return;
    setIsEnrolling(true);
    setActionError(null);
    try {
      const result = await enrollCampaignAccounts(id, { companyIds: [selectedCompanyId] });
      setSelectedCompanyId('');
      showToast(
        result?.enrolledCount > 0
          ? 'Target company added to campaign.'
          : 'Company is already targeted in this campaign.'
      );
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to add target company.');
    } finally {
      setIsEnrolling(false);
    }
  }

  async function handleEnrollmentStatusChange(companyId, enrollmentStatus) {
    setActionError(null);
    try {
      await updateCampaignAccountStatus(id, companyId, enrollmentStatus);
      showToast(`Company status updated to ${ENROLLMENT_STATUS_LABELS[enrollmentStatus]}.`);
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to update company enrollment status.');
    }
  }

  async function handleRemoveAccount(companyId) {
    setActionError(null);
    try {
      await removeCampaignAccount(id, companyId);
      showToast('Company removed from campaign targets.');
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to remove company from campaign.');
    }
  }

  async function handleRemoveAttribution(leadId) {
    setActionError(null);
    try {
      await attributeLeadCampaign(leadId, null);
      showToast('Lead attribution removed.');
      await loadAll();
    } catch (err) {
      setActionError(err?.message || 'Unable to remove lead attribution.');
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4" aria-label="Loading campaign details">
        <div className="h-24 rounded-card bg-subtle animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-24 rounded-card bg-subtle animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-card bg-subtle animate-pulse" />
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-6 space-y-3">
        <p className="text-[14px] font-medium text-[#991b1b]">
          {error || 'Campaign not found.'}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadAll}
            className="h-8 px-3 rounded-control border border-[#fecaca] bg-surface text-[12.5px] font-medium text-[#991b1b]"
          >
            Retry
          </button>
          <Link to="/campaigns" className="text-[13px] font-medium text-brand-primary hover:underline">
            ← Back to Campaigns
          </Link>
        </div>
      </div>
    );
  }

  const isArchived = campaign.status === 'archived';
  const allowedNext = ALLOWED_CAMPAIGN_TRANSITIONS[campaign.status] || [];
  const criteria = campaign.audienceCriteria || {};
  const hasCriteria =
    Boolean(criteria.industry) ||
    Boolean(criteria.country) ||
    criteria.minIntentScore != null ||
    (Array.isArray(criteria.companySizes) && criteria.companySizes.length > 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-card border border-hairline bg-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              to="/campaigns"
              className="text-[12.5px] font-medium text-brand-primary hover:underline"
            >
              ← Back to Campaigns
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
                {campaign.name}
              </h1>
              <span
                className={[
                  'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                  CAMPAIGN_STATUS_STYLES[campaign.status] || CAMPAIGN_STATUS_STYLES.draft,
                ].join(' ')}
              >
                {CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-secondary">
                {CAMPAIGN_CHANNEL_LABELS[campaign.channel] || campaign.channel}
              </span>
            </div>
          </div>

          {canManage && !isArchived && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="h-9 px-3.5 rounded-card border border-border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                Edit Campaign
              </button>
              {allowedNext.map((nextStatus) => (
                <button
                  key={nextStatus}
                  type="button"
                  disabled={isTransitioning}
                  onClick={() => handleStatusTransition(nextStatus)}
                  className={[
                    'h-9 px-3.5 rounded-card text-[13px] font-medium transition-colors disabled:opacity-50',
                    nextStatus === 'archived'
                      ? 'border border-[#fecaca] bg-[#fef2f2] text-[#991b1b] hover:bg-[#fee2e2]'
                      : 'bg-brand-primary text-white hover:bg-brand-hover',
                  ].join(' ')}
                >
                  {CAMPAIGN_TRANSITION_LABELS[nextStatus] || nextStatus}
                </button>
              ))}
            </div>
          )}
        </div>

        {campaign.description && (
          <p className="text-[14px] text-ink-secondary">{campaign.description}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[12.5px] text-ink-muted pt-1">
          <span>
            Schedule:{' '}
            <span className="text-ink-primary tabular-nums">
              {campaign.startDate || campaign.endDate
                ? `${formatShortDate(campaign.startDate)} – ${formatShortDate(campaign.endDate)}`
                : 'Not scheduled'}
            </span>
          </span>
          {campaign.targetLeadCount != null && (
            <span>
              Lead Goal:{' '}
              <span className="text-ink-primary tabular-nums">{campaign.targetLeadCount}</span>
            </span>
          )}
          {campaign.createdByUser && (
            <span>
              Owner: <span className="text-ink-primary">{campaign.createdByUser.name}</span>
            </span>
          )}
        </div>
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

      {actionError && (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-[13px] text-[#991b1b]"
        >
          {actionError}
        </div>
      )}

      {/* Performance Summary KPIs */}
      {metrics && (
        <section aria-label="Campaign Performance Summary" className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-card border border-hairline bg-surface p-4">
              <p className="text-[12px] uppercase tracking-[0.04em] font-medium text-ink-muted">
                Targeted Companies
              </p>
              <p className="mt-1 text-[24px] leading-[32px] font-semibold tabular-nums text-ink-primary">
                {metrics.targetCompanies}
              </p>
              <p className="mt-1 text-[12px] text-ink-secondary tabular-nums">
                {metrics.targetContacts} active contacts
              </p>
            </div>

            <div className="rounded-card border border-hairline bg-surface p-4">
              <p className="text-[12px] uppercase tracking-[0.04em] font-medium text-ink-muted">
                Attributed Leads
              </p>
              <p className="mt-1 text-[24px] leading-[32px] font-semibold tabular-nums text-ink-primary">
                {metrics.attributedLeads}
              </p>
              <p className="mt-1 text-[12px] text-ink-secondary tabular-nums">
                {metrics.attributedEnquiries} ERP enquiries
              </p>
            </div>

            <div className="rounded-card border border-hairline bg-surface p-4">
              <p className="text-[12px] uppercase tracking-[0.04em] font-medium text-ink-muted">
                Converted Leads
              </p>
              <p className="mt-1 text-[24px] leading-[32px] font-semibold tabular-nums text-ink-primary">
                {metrics.convertedLeads}
              </p>
              <p className="mt-1 text-[12px] text-ink-secondary tabular-nums">
                Account Conv: {metrics.accountConversionRate}% · Lead Conv: {metrics.leadConversionRate}%
              </p>
            </div>

            <div className="rounded-card border border-hairline bg-surface p-4">
              <p className="text-[12px] uppercase tracking-[0.04em] font-medium text-ink-muted">
                Target Account Activities
              </p>
              <p className="mt-1 text-[24px] leading-[32px] font-semibold tabular-nums text-ink-primary">
                {metrics.relevantActivityCount}
              </p>
              <p className="mt-1 text-[12px] text-ink-secondary tabular-nums">
                Attributed Pipeline: {formatCurrency(metrics.attributedPipelineValue)}
              </p>
            </div>
          </div>

          <div className="rounded-card border border-hairline bg-surface p-4">
            <h2 className="text-[14px] font-semibold text-ink-primary mb-2.5">
              Attributed Lead Status Breakdown
            </h2>
            <div className="flex flex-wrap gap-2">
              {LEAD_STAGES.map((stage) => (
                <span
                  key={stage}
                  className={[
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-control border text-[12px] font-medium',
                    STAGE_BADGE_CLASSES[stage] || STAGE_BADGE_CLASSES.new,
                  ].join(' ')}
                >
                  <span>{STAGE_LABELS[stage]}</span>
                  <span className="tabular-nums font-semibold">
                    {metrics.leadStatusBreakdown?.[stage] ?? 0}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Audience Criteria */}
      <section className="rounded-card border border-hairline bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-[15px] font-semibold text-ink-primary">Audience Criteria</h2>
          {canManage && !isArchived && (
            <button
              type="button"
              disabled={isEnrolling}
              onClick={handleEnrollByCriteria}
              className="h-8 px-3 rounded-control border border-border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              {isEnrolling ? 'Enrolling...' : 'Enroll Matching Accounts'}
            </button>
          )}
        </div>
        {hasCriteria ? (
          <div className="flex flex-wrap gap-3 text-[13px] text-ink-secondary">
            {criteria.industry && (
              <span>
                Industry: <strong className="text-ink-primary">{criteria.industry}</strong>
              </span>
            )}
            {criteria.country && (
              <span>
                Country: <strong className="text-ink-primary">{criteria.country}</strong>
              </span>
            )}
            {criteria.minIntentScore != null && (
              <span>
                Min Intent:{' '}
                <strong className="text-ink-primary tabular-nums">
                  {criteria.minIntentScore}/100
                </strong>
              </span>
            )}
            {Array.isArray(criteria.companySizes) && criteria.companySizes.length > 0 && (
              <span>
                Sizes:{' '}
                <strong className="text-ink-primary">
                  {criteria.companySizes.map((s) => COMPANY_SIZE_LABELS[s] || s).join(', ')}
                </strong>
              </span>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-ink-muted">
            No audience criteria specified. You can add target companies manually below.
          </p>
        )}
      </section>

      {/* Target Companies (CampaignAccounts) */}
      <section className="rounded-card border border-hairline bg-surface overflow-hidden">
        <div className="p-4 border-b border-hairline flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink-primary">
              Target Companies ({accounts.length})
            </h2>
            <p className="text-[12px] text-ink-muted">
              Companies enrolled in this campaign (distinct from attributed leads).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter target companies by status"
              value={enrollmentFilter}
              onChange={(e) => setEnrollmentFilter(e.target.value)}
              className="h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary"
            >
              <option value="">All Enrollment Statuses</option>
              {ENROLLMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {ENROLLMENT_STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            {canManage && !isArchived && (
              <div className="flex items-center gap-2">
                <div className="w-56">
                  <CompanySelector
                    value={selectedCompanyId}
                    onChange={(companyId) => setSelectedCompanyId(companyId || '')}
                  />
                </div>
                <button
                  type="button"
                  disabled={!selectedCompanyId || isEnrolling}
                  onClick={handleEnrollManualCompany}
                  className="h-9 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:bg-brand-hover disabled:opacity-50"
                >
                  Add Target
                </button>
              </div>
            )}
          </div>
        </div>

        {accounts.length === 0 ? (
          <p className="py-8 px-4 text-center text-[13px] text-ink-muted">
            No target companies enrolled in this campaign yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-10 bg-subtle border-b border-hairline text-[12px] uppercase tracking-[0.04em] font-medium text-ink-secondary">
                  <th scope="col" className="px-4">Company</th>
                  <th scope="col" className="px-4">Industry / Country</th>
                  <th scope="col" className="px-4 text-right">Intent Score</th>
                  <th scope="col" className="px-4">Enrollment</th>
                  <th scope="col" className="px-4 text-right">Added</th>
                  {canManage && !isArchived && (
                    <th scope="col" className="px-4 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13.5px]">
                {accounts.map((acc) => {
                  const company = acc.companySummary;
                  const companyId = String(acc.company);

                  return (
                    <tr key={acc.id} className="h-11 hover:bg-subtle">
                      <td className="px-4 font-medium text-ink-primary">
                        {company ? (
                          <Link
                            to={`/companies/${companyId}`}
                            className="text-brand-primary hover:underline"
                          >
                            {company.name}
                          </Link>
                        ) : (
                          'Unknown Company'
                        )}
                      </td>
                      <td className="px-4 text-ink-secondary">
                        {company ? `${company.industry} · ${company.country}` : '—'}
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-primary">
                        {company
                          ? `${company.intentScore ?? 0}/100 (${INTENT_LEVEL_LABELS[company.intentLevel] || 'Low'})`
                          : '—'}
                      </td>
                      <td className="px-4">
                        {canManage && !isArchived ? (
                          <select
                            aria-label={`Enrollment status for ${company?.name || companyId}`}
                            value={acc.enrollmentStatus}
                            onChange={(e) =>
                              handleEnrollmentStatusChange(companyId, e.target.value)
                            }
                            className="h-7 px-2 rounded-control border border-border-strong bg-surface text-[12px] font-medium text-ink-primary"
                          >
                            {ENROLLMENT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {ENROLLMENT_STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={[
                              'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                              ENROLLMENT_STATUS_STYLES[acc.enrollmentStatus] ||
                                ENROLLMENT_STATUS_STYLES.targeted,
                            ].join(' ')}
                          >
                            {ENROLLMENT_STATUS_LABELS[acc.enrollmentStatus] || acc.enrollmentStatus}
                          </span>
                        )}
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-secondary">
                        {formatShortDate(acc.addedAt)}
                      </td>
                      {canManage && !isArchived && (
                        <td className="px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveAccount(companyId)}
                            className="text-[12px] font-medium text-[#991b1b] hover:underline"
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Attributed Leads & ERP Enquiries */}
      <section className="rounded-card border border-hairline bg-surface overflow-hidden">
        <div className="p-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink-primary">
              Attributed Leads & Enquiries ({attributedLeads.length})
            </h2>
            <p className="text-[12px] text-ink-muted">
              Manually attributed Leads and ERP enquiries (original source and verification status preserved).
            </p>
          </div>

          {canAttributeLeads && !isArchived && (
            <button
              type="button"
              onClick={() => setIsAttributeOpen(true)}
              className="h-9 px-3.5 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
            >
              + Attribute Lead / Enquiry
            </button>
          )}
        </div>

        {attributedLeads.length === 0 ? (
          <p className="py-8 px-4 text-center text-[13px] text-ink-muted">
            No leads or ERP enquiries have been attributed to this campaign yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-10 bg-subtle border-b border-hairline text-[12px] uppercase tracking-[0.04em] font-medium text-ink-secondary">
                  <th scope="col" className="px-4">Lead Title</th>
                  <th scope="col" className="px-4">Company</th>
                  <th scope="col" className="px-4">Source</th>
                  <th scope="col" className="px-4">Stage</th>
                  <th scope="col" className="px-4 text-right">Est. Value</th>
                  {canAttributeLeads && !isArchived && (
                    <th scope="col" className="px-4 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13.5px]">
                {attributedLeads.map((lead) => {
                  const leadId = lead.id || String(lead._id);
                  const companyLabel =
                    lead.companySummary?.name || lead.enquiryCompanyName || 'Unlinked';

                  return (
                    <tr key={leadId} className="h-11 hover:bg-subtle">
                      <td className="px-4 font-medium text-ink-primary">
                        <Link to={`/leads/${leadId}`} className="text-brand-primary hover:underline">
                          {lead.title}
                        </Link>
                      </td>
                      <td className="px-4 text-ink-secondary">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{companyLabel}</span>
                          {lead.isVerifiedCompany === false && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[11px] font-medium text-[#92400e]">
                              Unverified Company
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 text-ink-secondary">
                        {SOURCE_LABELS[lead.source] || lead.source}
                      </td>
                      <td className="px-4">
                        <span
                          className={[
                            'inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium',
                            STAGE_BADGE_CLASSES[lead.status] || STAGE_BADGE_CLASSES.new,
                          ].join(' ')}
                        >
                          {STAGE_LABELS[lead.status] || lead.status}
                        </span>
                      </td>
                      <td className="px-4 text-right tabular-nums text-ink-primary">
                        {formatCurrency(lead.estimatedValue)}
                      </td>
                      {canAttributeLeads && !isArchived && (
                        <td className="px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveAttribution(leadId)}
                            className="text-[12px] font-medium text-[#991b1b] hover:underline"
                          >
                            Remove Attribution
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CampaignFormModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        initialCampaign={campaign}
        onSaved={() => {
          showToast('Campaign updated.');
          loadAll();
        }}
      />

      <AttributeLeadModal
        isOpen={isAttributeOpen}
        campaignId={id}
        campaignName={campaign.name}
        onClose={() => setIsAttributeOpen(false)}
        onAttributed={() => {
          showToast('Lead attributed to campaign.');
          loadAll();
        }}
      />
    </div>
  );
}
