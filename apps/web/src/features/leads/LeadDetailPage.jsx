import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { ContactSelector } from '../contacts/ContactSelector.jsx';
import {
  ALLOWED_TRANSITIONS,
  LEAD_SOURCES,
  OBJECT_ID_REGEX,
  SOURCE_LABELS,
  STAGE_LABELS,
  formatCurrency,
  formatShortDate,
} from './leadConstants.js';
import {
  archiveLead,
  getLead,
  linkLeadCompany,
  transitionLeadStatus,
  updateLead,
} from './leadsApi.js';
import { LeadStageBadge } from './LeadStageBadge.jsx';
import { LeadTransitionModal } from './LeadTransitionModal.jsx';
import { LinkVerifyCompanyModal } from './LinkVerifyCompanyModal.jsx';

/**
 * Lead detail & editing page (`/leads/:id`) with stage transitions, role-aware editing,
 * and archival support.
 */
export function LeadDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const canEditFields = user?.role !== USER_ROLES.MARKETING_MANAGER;
  const canReassignOrArchive =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [lead, setLead] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Editable form state
  const [title, setTitle] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('0');
  const [source, setSource] = useState('manual');
  const [assignedTo, setAssignedTo] = useState('');
  const [contact, setContact] = useState('');
  const [selectedContact, setSelectedContact] = useState(null);
  const [campaign, setCampaign] = useState('');
  const [notes, setNotes] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [isTransitionOpen, setIsTransitionOpen] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState('');

  const [isLinkVerifyOpen, setIsLinkVerifyOpen] = useState(false);
  const [isLinkingCompany, setIsLinkingCompany] = useState(false);
  const [linkCompanyError, setLinkCompanyError] = useState('');

  const [isArchiving, setIsArchiving] = useState(false);

  const syncForm = useCallback((doc) => {
    setTitle(doc?.title || '');
    setEstimatedValue(String(doc?.estimatedValue ?? 0));
    setSource(doc?.source || 'manual');
    setAssignedTo(doc?.assignedTo ? String(doc.assignedTo) : '');
    setContact(doc?.contact ? String(doc.contact) : '');
    setSelectedContact(doc?.contactSummary || null);
    setCampaign(doc?.campaign ? String(doc.campaign) : '');
    setNotes(doc?.notes || '');
  }, []);

  const fetchLead = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const doc = await getLead(id);
      setLead(doc);
      syncForm(doc);
    } catch (err) {
      setLoadError(err?.message || 'Unable to load lead details.');
    } finally {
      setIsLoading(false);
    }
  }, [id, syncForm]);

  useEffect(() => {
    fetchLead();
  }, [fetchLead]);

  async function handleSave(e) {
    e.preventDefault();
    setSaveError('');
    setSuccessMessage('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setSaveError('Lead title is required.');
      return;
    }

    const parsedValue = Number(estimatedValue === '' ? 0 : estimatedValue);
    if (!Number.isFinite(parsedValue) || parsedValue < 0) {
      setSaveError('Estimated value must be a finite number >= 0.');
      return;
    }

    const trimmedCampaign = campaign.trim();
    if (trimmedCampaign && !OBJECT_ID_REGEX.test(trimmedCampaign)) {
      setSaveError('Campaign ID must be a valid 24-character ObjectId.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      estimatedValue: parsedValue,
      source,
      campaign: trimmedCampaign || null,
      notes: notes.trim(),
    };

    if (lead?.company) {
      payload.contact = contact || null;
    }

    if (canReassignOrArchive) {
      const trimmedAssignee = assignedTo.trim();
      if (!OBJECT_ID_REGEX.test(trimmedAssignee)) {
        setSaveError('Assigned User ID must be a valid 24-character ObjectId.');
        return;
      }
      payload.assignedTo = trimmedAssignee;
    }

    setIsSaving(true);
    try {
      const updated = await updateLead(id, payload);
      setLead(updated);
      syncForm(updated);
      setSuccessMessage('Lead details updated.');
    } catch (err) {
      setSaveError(err?.message || 'Failed to save lead changes.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTransitionConfirm(payload) {
    setIsTransitioning(true);
    setTransitionError('');
    setSuccessMessage('');
    try {
      const updated = await transitionLeadStatus(id, payload);
      setLead(updated);
      syncForm(updated);
      setIsTransitionOpen(false);
      setSuccessMessage(`Stage updated to ${STAGE_LABELS[updated.status]}.`);
    } catch (err) {
      setTransitionError(err?.message || 'Failed to transition lead stage.');
    } finally {
      setIsTransitioning(false);
    }
  }

  async function handleArchive() {
    setIsArchiving(true);
    setSaveError('');
    try {
      await archiveLead(id);
      navigate('/leads', { replace: true });
    } catch (err) {
      setSaveError(err?.message || 'Failed to archive lead.');
      setIsArchiving(false);
    }
  }

  async function handleLinkCompanyConfirm(payload) {
    setIsLinkingCompany(true);
    setLinkCompanyError('');
    setSuccessMessage('');
    try {
      const updated = await linkLeadCompany(id, payload);
      setLead(updated);
      syncForm(updated);
      setIsLinkVerifyOpen(false);
      setSuccessMessage('Company linked and verified.');
    } catch (err) {
      setLinkCompanyError(err?.message || 'Failed to link company.');
    } finally {
      setIsLinkingCompany(false);
    }
  }

  if (isLoading) {
    return (
      <div
        role="status"
        className="rounded-card border border-hairline bg-surface p-8 text-center text-[13px] text-ink-secondary"
      >
        Loading lead details...
      </div>
    );
  }

  if (loadError || !lead) {
    return (
      <div className="space-y-3">
        <Link to="/leads" className="text-[13px] font-medium text-brand-primary hover:underline">
          ← Back to Leads
        </Link>
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-5 text-[13px] text-[#991b1b]"
        >
          {loadError || 'Lead not found.'}
        </div>
      </div>
    );
  }

  const nextStages = ALLOWED_TRANSITIONS[lead.status] || [];
  const isReadOnly = !canEditFields || lead.isArchived;

  return (
    <div className="space-y-4">
      <div>
        <Link to="/leads" className="text-[13px] font-medium text-brand-primary hover:underline">
          ← Back to Leads
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-card border border-hairline bg-surface p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
              {lead.title}
            </h1>
            <LeadStageBadge status={lead.status} />
            {lead.isVerifiedCompany === false && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[12px] font-medium text-[#92400e]">
                Unverified Enquiry
              </span>
            )}
            {lead.isArchived && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-control border border-hairline bg-subtle text-[12px] font-medium text-ink-muted">
                Archived
              </span>
            )}
          </div>
          <p className="text-[13px] text-ink-secondary">
            {lead.companySummary?.name || lead.enquiryCompanyName || 'No company linked'} ·{' '}
            <span className="tabular-nums font-medium text-ink-primary">
              {formatCurrency(lead.estimatedValue)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditFields && lead.isVerifiedCompany === false && !lead.isArchived && (
            <button
              type="button"
              onClick={() => {
                setLinkCompanyError('');
                setIsLinkVerifyOpen(true);
              }}
              className="h-9 px-3.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[13px] font-medium text-[#92400e] hover:bg-[#fef3c7]"
            >
              Link / Verify Company
            </button>
          )}

          {canEditFields && nextStages.length > 0 && !lead.isArchived && (
            <button
              type="button"
              onClick={() => {
                setTransitionError('');
                setIsTransitionOpen(true);
              }}
              className="h-9 px-3.5 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
            >
              Advance Stage
            </button>
          )}

          {canReassignOrArchive && !lead.isArchived && (
            <button
              type="button"
              onClick={handleArchive}
              disabled={isArchiving}
              className="h-9 px-3.5 rounded-control border border-[#fecaca] bg-surface text-[13px] font-medium text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50"
            >
              {isArchiving ? 'Archiving...' : 'Archive Lead'}
            </button>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Editable Details */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 rounded-card border border-hairline bg-surface p-4 space-y-4"
        >
          <h2 className="text-[15px] font-semibold text-ink-primary">Lead Details</h2>

          <div>
            <label htmlFor="detail-title" className="block text-[13px] font-medium text-ink-primary mb-1">
              Title
            </label>
            <input
              id="detail-title"
              type="text"
              maxLength={160}
              disabled={isReadOnly}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="detail-value"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Estimated Value (USD)
              </label>
              <input
                id="detail-value"
                type="number"
                min={0}
                step="1"
                disabled={isReadOnly}
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary tabular-nums disabled:bg-subtle"
              />
            </div>

            <div>
              <label
                htmlFor="detail-source"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Source
              </label>
              <select
                id="detail-source"
                disabled={isReadOnly}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="detail-campaign"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Campaign ID
              </label>
              <input
                id="detail-campaign"
                type="text"
                disabled={isReadOnly}
                value={campaign}
                onChange={(e) => setCampaign(e.target.value)}
                placeholder="Unattributed"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
              />
            </div>

            <div>
              <label
                htmlFor="detail-assigned"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Assigned User ID
              </label>
              <input
                id="detail-assigned"
                type="text"
                disabled={isReadOnly || !canReassignOrArchive}
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
              />
            </div>
          </div>

          {lead.company && (
            <ContactSelector
              id="detail-contact"
              label="Contact"
              disabled={isReadOnly}
              companyId={String(lead.company)}
              value={contact}
              selectedContact={selectedContact}
              onChange={(nextId, contactObj) => {
                setContact(nextId);
                setSelectedContact(contactObj);
              }}
            />
          )}

          <div>
            <label htmlFor="detail-notes" className="block text-[13px] font-medium text-ink-primary mb-1">
              Notes
            </label>
            <textarea
              id="detail-notes"
              rows={4}
              maxLength={2000}
              disabled={isReadOnly}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
            >
              {saveError}
            </div>
          )}

          {!isReadOnly && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </form>

        {/* Right: Metadata & Lifecycle Summary */}
        <div className="rounded-card border border-hairline bg-surface p-4 space-y-3 h-fit">
          <h2 className="text-[15px] font-semibold text-ink-primary">Pipeline Summary</h2>

          <dl className="space-y-2.5 text-[13px]">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Assigned To</dt>
              <dd className="font-medium text-ink-primary text-right">
                {lead.assignedToUser?.name || String(lead.assignedTo)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Company</dt>
              <dd className="font-medium text-ink-primary text-right">
                {lead.company ? (
                  <Link
                    to={`/companies/${lead.company}`}
                    className="text-brand-primary hover:underline"
                  >
                    {lead.companySummary?.name || String(lead.company)}
                  </Link>
                ) : (
                  lead.enquiryCompanyName || '—'
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Contact</dt>
              <dd className="text-ink-primary text-right">
                {lead.contactSummary
                  ? `${lead.contactSummary.firstName} ${lead.contactSummary.lastName}`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Campaign</dt>
              <dd className="text-ink-primary text-right">
                {lead.campaignSummary?.name || 'Unattributed'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Created</dt>
              <dd className="tabular-nums text-ink-secondary">{formatShortDate(lead.createdAt)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Last Updated</dt>
              <dd className="tabular-nums text-ink-secondary">{formatShortDate(lead.updatedAt)}</dd>
            </div>
            {lead.convertedAt && (
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Converted At</dt>
                <dd className="tabular-nums text-[#065f46] font-medium">
                  {formatShortDate(lead.convertedAt)}
                </dd>
              </div>
            )}
            {lead.lostReason && (
              <div className="pt-2 border-t border-hairline">
                <dt className="text-ink-muted mb-1">Lost Reason</dt>
                <dd className="rounded-control border border-[#fecaca] bg-[#fef2f2] p-2 text-[12.5px] text-[#991b1b]">
                  {lead.lostReason}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {isTransitionOpen && (
        <LeadTransitionModal
          lead={lead}
          isSubmitting={isTransitioning}
          error={transitionError}
          onClose={() => setIsTransitionOpen(false)}
          onConfirm={handleTransitionConfirm}
        />
      )}

      {isLinkVerifyOpen && (
        <LinkVerifyCompanyModal
          lead={lead}
          isSubmitting={isLinkingCompany}
          error={linkCompanyError}
          onClose={() => setIsLinkVerifyOpen(false)}
          onConfirm={handleLinkCompanyConfirm}
        />
      )}
    </div>
  );
}
