import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { ContactFormModal } from '../contacts/ContactFormModal.jsx';
import {
  archiveContact,
  createContact,
  listContacts,
  setPrimaryContact,
  updateContact,
} from '../contacts/contactsApi.js';
import { CreateLeadModal } from '../leads/CreateLeadModal.jsx';
import { createLead, listLeads } from '../leads/leadsApi.js';
import { LeadStageBadge } from '../leads/LeadStageBadge.jsx';
import { ArchiveConfirmModal } from './ArchiveConfirmModal.jsx';
import {
  archiveCompany,
  getCompany,
  listCompanyActivities,
  recalculateCompanyIntent,
  updateCompany,
} from './companiesApi.js';
import {
  ACTIVITY_EVENT_LABELS,
  ACTIVITY_EVENT_TYPES,
  COMPANY_SIZE_LABELS,
  COMPANY_STATUS_LABELS,
  COMPANY_STATUS_STYLES,
  INTENT_LEVEL_LABELS,
  INTENT_LEVEL_STYLES,
  OBJECT_ID_REGEX,
  formatActivityMetadataSummary,
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatShortDate,
} from './companyConstants.js';
import { CompanyFormModal } from './CompanyFormModal.jsx';

/**
 * Company Detail Workspace (`/companies/:id`).
 */
export function CompanyDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const canEdit = user?.role !== USER_ROLES.MARKETING_MANAGER;
  const canManageOwnerOrArchive =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [company, setCompany] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [leads, setLeads] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [actionError, setActionError] = useState('');

  // Company modals
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [companyFormError, setCompanyFormError] = useState('');

  const [isReassignOpen, setIsReassignOpen] = useState(false);
  const [reassignOwnerId, setReassignOwnerId] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);
  const [reassignError, setReassignError] = useState('');

  const [isArchiveCompanyOpen, setIsArchiveCompanyOpen] = useState(false);
  const [isArchivingCompany, setIsArchivingCompany] = useState(false);
  const [archiveCompanyError, setArchiveCompanyError] = useState('');

  // Contact modals
  const [contactFormTarget, setContactFormTarget] = useState(null);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [contactFormError, setContactFormError] = useState('');
  const [archiveContactTarget, setArchiveContactTarget] = useState(null);
  const [isArchivingContact, setIsArchivingContact] = useState(false);
  const [archiveContactError, setArchiveContactError] = useState('');
  const [primaryPendingId, setPrimaryPendingId] = useState('');

  // Lead modal
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  const [isCreatingLead, setIsCreatingLead] = useState(false);
  const [createLeadError, setCreateLeadError] = useState('');

  // Activity Timeline & Intent recalculation
  const [activities, setActivities] = useState([]);
  const [activitiesMeta, setActivitiesMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [activityEventFilter, setActivityEventFilter] = useState('');
  const [activityPage, setActivityPage] = useState(1);
  const [isLoadingActivities, setIsLoadingActivities] = useState(false);
  const [activitiesError, setActivitiesError] = useState('');
  const [isRecalculatingIntent, setIsRecalculatingIntent] = useState(false);

  const fetchWorkspace = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const [companyDoc, contactsRes, leadsRes] = await Promise.all([
        getCompany(id),
        listContacts({ company: id, limit: 50 }),
        listLeads({ company: id, limit: 50 }),
      ]);
      setCompany(companyDoc);
      setContacts(contactsRes.contacts || []);
      setLeads(leadsRes.leads || []);
    } catch (err) {
      setLoadError(err?.message || 'Unable to load company workspace.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const fetchActivities = useCallback(async () => {
    setIsLoadingActivities(true);
    setActivitiesError('');
    try {
      const res = await listCompanyActivities(id, {
        eventType: activityEventFilter || undefined,
        page: activityPage,
        limit: 10,
      });
      setActivities(res.activities || []);
      setActivitiesMeta(res.meta || { page: 1, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      setActivitiesError(err?.message || 'Unable to load activity timeline.');
    } finally {
      setIsLoadingActivities(false);
    }
  }, [id, activityEventFilter, activityPage]);

  useEffect(() => {
    if (company) {
      fetchActivities();
    }
  }, [company, fetchActivities]);

  async function handleRecalculateIntent() {
    setIsRecalculatingIntent(true);
    setActionError('');
    setSuccessMessage('');
    try {
      const result = await recalculateCompanyIntent(id);
      if (result) {
        setCompany((prev) =>
          prev
            ? {
                ...prev,
                intentScore: result.intentScore,
                intentLevel: result.intentLevel,
                lastActivityAt: result.lastActivityAt ?? prev.lastActivityAt,
              }
            : prev
        );
      }
      setSuccessMessage('Buying intent score recalculated.');
    } catch (err) {
      setActionError(err?.message || 'Failed to recalculate buying intent.');
    } finally {
      setIsRecalculatingIntent(false);
    }
  }

  async function handleEditCompanySubmit(payload) {
    setIsSavingCompany(true);
    setCompanyFormError('');
    setSuccessMessage('');
    try {
      const updated = await updateCompany(id, payload);
      setCompany(updated);
      setIsEditOpen(false);
      setSuccessMessage('Company details updated.');
    } catch (err) {
      setCompanyFormError(err?.message || 'Failed to update company.');
    } finally {
      setIsSavingCompany(false);
    }
  }

  async function handleReassignSubmit(e) {
    e.preventDefault();
    setReassignError('');
    const trimmed = reassignOwnerId.trim();
    if (!OBJECT_ID_REGEX.test(trimmed)) {
      setReassignError('Owner User ID must be a valid 24-character ObjectId.');
      return;
    }

    setIsReassigning(true);
    setSuccessMessage('');
    try {
      const updated = await updateCompany(id, { owner: trimmed });
      setCompany(updated);
      setIsReassignOpen(false);
      setSuccessMessage('Company owner reassigned.');
    } catch (err) {
      setReassignError(err?.message || 'Failed to reassign company owner.');
    } finally {
      setIsReassigning(false);
    }
  }

  async function handleArchiveCompanyConfirm() {
    setIsArchivingCompany(true);
    setArchiveCompanyError('');
    try {
      await archiveCompany(id);
      navigate('/companies', { replace: true });
    } catch (err) {
      setArchiveCompanyError(err?.message || 'Failed to archive company.');
      setIsArchivingCompany(false);
    }
  }

  async function handleContactFormSubmit(payload) {
    setIsSavingContact(true);
    setContactFormError('');
    setSuccessMessage('');
    try {
      if (contactFormTarget?.mode === 'edit' && contactFormTarget.contact) {
        await updateContact(contactFormTarget.contact._id || contactFormTarget.contact.id, payload);
        setSuccessMessage('Contact updated.');
      } else {
        await createContact({ ...payload, company: id });
        setSuccessMessage('Contact added.');
      }
      setContactFormTarget(null);
      await fetchWorkspace();
    } catch (err) {
      setContactFormError(err?.message || 'Failed to save contact.');
    } finally {
      setIsSavingContact(false);
    }
  }

  async function handleSetPrimary(contact) {
    const contactId = contact._id || contact.id;
    setPrimaryPendingId(contactId);
    setActionError('');
    setSuccessMessage('');
    try {
      await setPrimaryContact(contactId);
      setSuccessMessage(`${contact.firstName} ${contact.lastName} set as primary contact.`);
      await fetchWorkspace();
    } catch (err) {
      setActionError(err?.message || 'Failed to set primary contact.');
    } finally {
      setPrimaryPendingId('');
    }
  }

  async function handleArchiveContactConfirm() {
    if (!archiveContactTarget) return;
    setIsArchivingContact(true);
    setArchiveContactError('');
    setSuccessMessage('');
    try {
      await archiveContact(archiveContactTarget._id || archiveContactTarget.id);
      setArchiveContactTarget(null);
      setSuccessMessage('Contact archived.');
      await fetchWorkspace();
    } catch (err) {
      setArchiveContactError(err?.message || 'Failed to archive contact.');
    } finally {
      setIsArchivingContact(false);
    }
  }

  async function handleCreateLeadSubmit(payload) {
    setIsCreatingLead(true);
    setCreateLeadError('');
    setSuccessMessage('');
    try {
      const created = await createLead({ ...payload, company: id });
      setIsAddLeadOpen(false);
      setSuccessMessage(`Lead "${created?.title || payload.title}" created.`);
      await fetchWorkspace();
    } catch (err) {
      setCreateLeadError(err?.message || 'Failed to create lead.');
    } finally {
      setIsCreatingLead(false);
    }
  }

  if (isLoading) {
    return (
      <div
        role="status"
        className="rounded-card border border-hairline bg-surface p-8 text-center text-[13px] text-ink-secondary"
      >
        Loading company workspace...
      </div>
    );
  }

  if (loadError || !company) {
    return (
      <div className="space-y-3">
        <Link to="/companies" className="text-[13px] font-medium text-brand-primary hover:underline">
          ← Back to Companies
        </Link>
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#991b1b]"
        >
          <span>{loadError || 'Company not found.'}</span>
          <button
            type="button"
            onClick={fetchWorkspace}
            className="h-8 px-3 rounded-control border border-[#fecaca] bg-surface text-[12.5px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const intentLevel = company.intentLevel || 'low';
  const intentScore = Number(company.intentScore ?? 0);
  const intentStyle = INTENT_LEVEL_STYLES[intentLevel] || INTENT_LEVEL_STYLES.low;
  const isReadOnly = !canEdit || company.isArchived;

  return (
    <div className="space-y-4">
      <div>
        <Link to="/companies" className="text-[13px] font-medium text-brand-primary hover:underline">
          ← Back to Companies
        </Link>
      </div>

      {/* Header */}
      <div className="rounded-card border border-hairline bg-surface p-4 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
              {company.name}
            </h1>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium ${
                COMPANY_STATUS_STYLES[company.status] || COMPANY_STATUS_STYLES.prospect
              }`}
            >
              {COMPANY_STATUS_LABELS[company.status] || company.status}
            </span>
            {company.isArchived && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-muted">
                Archived
              </span>
            )}
          </div>
          <p className="text-[13px] text-ink-secondary">
            {company.domain ? `${company.domain} · ` : ''}
            {company.industry} · {company.country} · Owner:{' '}
            <span className="font-medium text-ink-primary">
              {company.ownerUser?.name || String(company.owner)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  setContactFormError('');
                  setContactFormTarget({ mode: 'create' });
                }}
                className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                + Add Contact
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateLeadError('');
                  setIsAddLeadOpen(true);
                }}
                className="h-9 px-3 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
              >
                + Add Lead
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompanyFormError('');
                  setIsEditOpen(true);
                }}
                className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                Edit Company
              </button>
            </>
          )}

          {canManageOwnerOrArchive && !company.isArchived && (
            <>
              <button
                type="button"
                onClick={() => {
                  setReassignError('');
                  setReassignOwnerId(company.owner ? String(company.owner) : '');
                  setIsReassignOpen(true);
                }}
                className="h-9 px-3 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                Reassign Owner
              </button>
              <button
                type="button"
                onClick={() => {
                  setArchiveCompanyError('');
                  setIsArchiveCompanyOpen(true);
                }}
                className="h-9 px-3 rounded-control border border-[#fecaca] bg-surface text-[13px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
              >
                Archive Company
              </button>
            </>
          )}
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {successMessage}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Firmographics, Stored Intent & Future Activity Placeholder */}
        <div className="lg:col-span-5 space-y-4">
          {/* Buying Intent Score */}
          <section className="rounded-card border border-hairline bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-ink-primary">Buying Intent</h2>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium ${intentStyle.badge}`}
                >
                  {INTENT_LEVEL_LABELS[intentLevel]}
                </span>
                {canManageOwnerOrArchive && !company.isArchived && (
                  <button
                    type="button"
                    disabled={isRecalculatingIntent}
                    onClick={handleRecalculateIntent}
                    className="h-7 px-2.5 rounded-control border border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
                  >
                    {isRecalculatingIntent ? 'Recalculating...' : 'Recalculate'}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-[24px] leading-[32px] font-semibold tabular-nums text-ink-primary">
                {intentScore} / 100
              </span>
              <span className="text-[12px] text-ink-muted tabular-nums">
                Last Activity: {formatShortDate(company.lastActivityAt)}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-hairline overflow-hidden">
              <div
                className={`h-full ${intentStyle.bar}`}
                style={{ width: `${Math.min(100, Math.max(0, intentScore))}%` }}
              />
            </div>
            <p className="text-[11.5px] text-ink-muted tabular-nums">
              Weights: +5 Home · +10 Product · +20 Pricing · +15 Brochure · +30 Contact · +10 Repeat
            </p>
          </section>

          {/* Firmographic Profile */}
          <section className="rounded-card border border-hairline bg-surface p-4 space-y-3">
            <h2 className="text-[15px] font-semibold text-ink-primary">Firmographics</h2>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Industry</dt>
                <dd className="text-ink-primary font-medium">{company.industry}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Country</dt>
                <dd className="text-ink-primary">{company.country}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">City / Location</dt>
                <dd className="text-ink-primary text-right">
                  {[company.city, company.location].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Company Size</dt>
                <dd className="text-ink-primary">
                  {COMPANY_SIZE_LABELS[company.companySize] || company.companySize}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Employees</dt>
                <dd className="text-ink-primary tabular-nums">
                  {company.employeeCount !== undefined ? formatNumber(company.employeeCount) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Annual Revenue</dt>
                <dd className="text-ink-primary tabular-nums">
                  {company.annualRevenue !== undefined ? formatCurrency(company.annualRevenue) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Website</dt>
                <dd className="text-ink-primary truncate max-w-[220px]">
                  {company.website ? (
                    <a
                      href={company.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-brand-primary hover:underline"
                    >
                      {company.website}
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Created</dt>
                <dd className="text-ink-secondary tabular-nums">
                  {formatShortDate(company.createdAt)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Activity Timeline */}
          <section className="rounded-card border border-hairline bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-ink-primary">
                Activity Timeline ({activitiesMeta.total ?? activities.length})
              </h2>
              <select
                aria-label="Filter activities by event type"
                value={activityEventFilter}
                onChange={(e) => {
                  setActivityEventFilter(e.target.value);
                  setActivityPage(1);
                }}
                className="h-8 px-2.5 rounded-control border border-strong bg-surface text-[12.5px] text-ink-primary"
              >
                <option value="">All Events</option>
                {ACTIVITY_EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {ACTIVITY_EVENT_LABELS[type] || type}
                  </option>
                ))}
              </select>
            </div>

            {isLoadingActivities ? (
              <div role="status" className="py-4 text-center text-[13px] text-ink-secondary">
                Loading activity timeline...
              </div>
            ) : activitiesError ? (
              <div
                role="alert"
                className="rounded-control border border-[#fecaca] bg-[#fef2f2] p-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#991b1b]"
              >
                <span>{activitiesError}</span>
                <button
                  type="button"
                  onClick={fetchActivities}
                  className="h-7 px-2.5 rounded-control border border-[#fecaca] bg-surface text-[12px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
                >
                  Retry
                </button>
              </div>
            ) : activities.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-3">
                {activityEventFilter
                  ? 'No activities match the selected event type.'
                  : 'No ERP activity recorded yet for this account.'}
              </p>
            ) : (
              <div className="space-y-3">
                <ul className="relative border-l-2 border-hairline ml-2 space-y-3 pl-4">
                  {activities.map((activity) => {
                    const actId = activity._id || activity.id;
                    const summary = formatActivityMetadataSummary(activity);
                    return (
                      <li key={actId} className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-primary border-2 border-surface"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-ink-primary">
                            {ACTIVITY_EVENT_LABELS[activity.eventType] || activity.eventType}
                          </span>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-control border border-[#a7f3d0] bg-[#ecfdf5] text-[11px] font-medium tabular-nums text-[#065f46]">
                            +{activity.pointsAwarded} pts
                          </span>
                        </div>
                        {summary && (
                          <p className="text-[12px] text-ink-secondary mt-0.5 break-words">
                            {summary}
                          </p>
                        )}
                        <p className="text-[11.5px] text-ink-muted tabular-nums mt-0.5">
                          {formatDateTime(activity.occurredAt || activity.createdAt)}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                {activitiesMeta.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-hairline text-[12px] text-ink-secondary">
                    <span className="tabular-nums">
                      Page {activitiesMeta.page} of {activitiesMeta.totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={activityPage <= 1}
                        onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                        className="h-7 px-2.5 rounded-control border border-strong bg-surface text-ink-primary disabled:opacity-50"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={activityPage >= activitiesMeta.totalPages}
                        onClick={() => setActivityPage((p) => p + 1)}
                        className="h-7 px-2.5 rounded-control border border-strong bg-surface text-ink-primary disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Planned Modules Notice */}
          <section className="rounded-card border border-hairline bg-subtle p-4 space-y-1.5">
            <h2 className="text-[14px] font-semibold text-ink-primary">
              Campaigns &amp; Follow-up Tasks
            </h2>
            <p className="text-[12.5px] text-ink-secondary">
              ABM campaign enrollments and follow-up tasks are planned for upcoming milestones and
              are not yet enabled.
            </p>
          </section>
        </div>

        {/* Right Column: Contacts & Leads */}
        <div className="lg:col-span-7 space-y-4">
          {/* Contacts Section */}
          <section className="rounded-card border border-hairline bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink-primary">
                Contacts ({contacts.length})
              </h2>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setContactFormError('');
                    setContactFormTarget({ mode: 'create' });
                  }}
                  className="text-[12.5px] font-medium text-brand-primary hover:underline"
                >
                  + Add Contact
                </button>
              )}
            </div>

            {contacts.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-3">
                No active contacts linked to this company yet.
              </p>
            ) : (
              <div className="divide-y divide-hairline">
                {contacts.map((contact) => {
                  const contactId = contact._id || contact.id;
                  return (
                    <div
                      key={contactId}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-ink-primary">
                            {contact.firstName} {contact.lastName}
                          </span>
                          {contact.isPrimary && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-control border border-[#a7f3d0] bg-[#ecfdf5] text-[11px] font-medium text-[#065f46]">
                              Primary
                            </span>
                          )}
                        </div>
                        <p className="text-[12px] text-ink-secondary">
                          {[contact.jobTitle, contact.department, contact.email]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>

                      {!isReadOnly && (
                        <div className="flex items-center gap-2 text-[12px]">
                          {!contact.isPrimary && (
                            <button
                              type="button"
                              disabled={primaryPendingId === contactId}
                              onClick={() => handleSetPrimary(contact)}
                              className="font-medium text-brand-primary hover:underline disabled:opacity-50"
                            >
                              {primaryPendingId === contactId ? 'Setting...' : 'Set Primary'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setContactFormError('');
                              setContactFormTarget({ mode: 'edit', contact });
                            }}
                            className="font-medium text-ink-secondary hover:text-ink-primary"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveContactError('');
                              setArchiveContactTarget(contact);
                            }}
                            className="font-medium text-[#991b1b] hover:underline"
                          >
                            Archive
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Leads Section */}
          <section className="rounded-card border border-hairline bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink-primary">
                Leads ({leads.length})
              </h2>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateLeadError('');
                    setIsAddLeadOpen(true);
                  }}
                  className="text-[12.5px] font-medium text-brand-primary hover:underline"
                >
                  + Add Lead
                </button>
              )}
            </div>

            {leads.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-3">
                No leads associated with this company yet.
              </p>
            ) : (
              <div className="divide-y divide-hairline">
                {leads.map((lead) => {
                  const leadId = lead._id || lead.id;
                  return (
                    <div
                      key={leadId}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <Link
                          to={`/leads/${leadId}`}
                          className="text-[13px] font-medium text-ink-primary hover:text-brand-primary"
                        >
                          {lead.title}
                        </Link>
                        <p className="text-[12px] text-ink-secondary tabular-nums">
                          {formatCurrency(lead.estimatedValue)} · Owner:{' '}
                          {lead.assignedToUser?.name || String(lead.assignedTo)}
                        </p>
                      </div>
                      <LeadStageBadge status={lead.status} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {isEditOpen && (
        <CompanyFormModal
          user={user}
          initialCompany={company}
          isSubmitting={isSavingCompany}
          error={companyFormError}
          onClose={() => setIsEditOpen(false)}
          onSubmit={handleEditCompanySubmit}
        />
      )}

      {isReassignOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-owner-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
        >
          <div className="w-full max-w-[420px] rounded-modal border border-hairline bg-surface p-5 shadow-popover space-y-4">
            <h2
              id="reassign-owner-title"
              className="text-[16px] leading-[22px] font-semibold text-ink-primary"
            >
              Reassign Company Owner
            </h2>
            <form onSubmit={handleReassignSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="reassign-owner-id"
                  className="block text-[13px] font-medium text-ink-primary mb-1"
                >
                  New Owner User ID <span className="text-[#991b1b]">*</span>
                </label>
                <input
                  id="reassign-owner-id"
                  type="text"
                  value={reassignOwnerId}
                  onChange={(e) => setReassignOwnerId(e.target.value)}
                  placeholder="24-char Sales Rep / Manager User ID"
                  className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
                />
              </div>
              {reassignError && (
                <div
                  role="alert"
                  className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
                >
                  {reassignError}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsReassignOpen(false)}
                  disabled={isReassigning}
                  className="h-9 px-3.5 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isReassigning}
                  className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50"
                >
                  {isReassigning ? 'Reassigning...' : 'Reassign Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isArchiveCompanyOpen && (
        <ArchiveConfirmModal
          title="Archive Company"
          description={`Archive "${company.name}"? It will be excluded from active lists and new contact/lead creation while preserving historical leads and contacts.`}
          confirmLabel="Archive Company"
          isSubmitting={isArchivingCompany}
          error={archiveCompanyError}
          onClose={() => setIsArchiveCompanyOpen(false)}
          onConfirm={handleArchiveCompanyConfirm}
        />
      )}

      {contactFormTarget && (
        <ContactFormModal
          user={user}
          lockedCompany={company}
          initialContact={contactFormTarget.mode === 'edit' ? contactFormTarget.contact : null}
          isSubmitting={isSavingContact}
          error={contactFormError}
          onClose={() => setContactFormTarget(null)}
          onSubmit={handleContactFormSubmit}
        />
      )}

      {archiveContactTarget && (
        <ArchiveConfirmModal
          title="Archive Contact"
          description={`Archive "${archiveContactTarget.firstName} ${archiveContactTarget.lastName}"?`}
          confirmLabel="Archive Contact"
          isSubmitting={isArchivingContact}
          error={archiveContactError}
          onClose={() => setArchiveContactTarget(null)}
          onConfirm={handleArchiveContactConfirm}
        />
      )}

      {isAddLeadOpen && (
        <CreateLeadModal
          user={user}
          lockedCompany={company}
          isSubmitting={isCreatingLead}
          error={createLeadError}
          onClose={() => setIsAddLeadOpen(false)}
          onSubmit={handleCreateLeadSubmit}
        />
      )}
    </div>
  );
}
