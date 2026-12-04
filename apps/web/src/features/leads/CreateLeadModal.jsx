import { useState } from 'react';
import { USER_ROLES } from '../auth/roles.js';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import { ContactSelector } from '../contacts/ContactSelector.jsx';
import { LEAD_SOURCES, OBJECT_ID_REGEX, SOURCE_LABELS } from './leadConstants.js';

/**
 * Modal for creating a new CRM lead (initial stage is always enforced as 'new' by the backend).
 */
export function CreateLeadModal({
  user,
  lockedCompany = null,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}) {
  const isMarketing = user?.role === USER_ROLES.MARKETING_MANAGER;
  const canAssignOthers =
    user?.role === USER_ROLES.ADMIN ||
    user?.role === USER_ROLES.SALES_MANAGER ||
    isMarketing;

  const [title, setTitle] = useState('');
  const [company, setCompany] = useState(
    lockedCompany ? String(lockedCompany._id || lockedCompany.id) : ''
  );
  const [selectedCompany, setSelectedCompany] = useState(lockedCompany || null);
  const [contact, setContact] = useState('');
  const [selectedContact, setSelectedContact] = useState(null);
  const [source, setSource] = useState(isMarketing ? 'campaign' : 'manual');
  const [campaign, setCampaign] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('0');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Lead title is required.');
      return;
    }

    const trimmedCompany = company.trim();
    if (!OBJECT_ID_REGEX.test(trimmedCompany)) {
      setValidationError('Please select a valid active Company.');
      return;
    }

    const trimmedContact = contact.trim();
    if (trimmedContact && !OBJECT_ID_REGEX.test(trimmedContact)) {
      setValidationError('Contact ID must be a valid 24-character ObjectId.');
      return;
    }

    const trimmedCampaign = campaign.trim();
    if (isMarketing && !trimmedCampaign) {
      setValidationError('Marketing Managers must provide a valid Campaign ID.');
      return;
    }
    if (trimmedCampaign && !OBJECT_ID_REGEX.test(trimmedCampaign)) {
      setValidationError('Campaign ID must be a valid 24-character ObjectId.');
      return;
    }

    const trimmedAssignedTo = assignedTo.trim();
    if (trimmedAssignedTo && !OBJECT_ID_REGEX.test(trimmedAssignedTo)) {
      setValidationError('Assigned User ID must be a valid 24-character ObjectId.');
      return;
    }

    const parsedValue = Number(estimatedValue === '' ? 0 : estimatedValue);
    if (!Number.isFinite(parsedValue) || parsedValue < 0) {
      setValidationError('Estimated value must be a number >= 0.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      company: trimmedCompany,
      source: isMarketing ? 'campaign' : source,
      estimatedValue: parsedValue,
    };

    if (trimmedContact) payload.contact = trimmedContact;
    if (trimmedCampaign) payload.campaign = trimmedCampaign;
    if (canAssignOthers && trimmedAssignedTo) payload.assignedTo = trimmedAssignedTo;
    if (notes.trim()) payload.notes = notes.trim();

    onSubmit(payload);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-lead-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-lg rounded-modal border border-hairline bg-surface p-5 shadow-popover max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2
            id="create-lead-modal-title"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            New Lead
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] text-ink-muted hover:text-ink-primary"
            aria-label="Close modal"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="lead-title" className="block text-[13px] font-medium text-ink-primary mb-1">
              Lead Title <span className="text-[#991b1b]">*</span>
            </label>
            <input
              id="lead-title"
              type="text"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Enterprise ERP Suite Rollout"
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CompanySelector
              id="lead-company"
              label="Company"
              required
              disabled={Boolean(lockedCompany)}
              allowClear={!lockedCompany}
              value={company}
              selectedCompany={selectedCompany}
              onChange={(nextCompanyId, companyObj) => {
                setCompany(nextCompanyId);
                setSelectedCompany(companyObj);
                if (String(nextCompanyId) !== String(company)) {
                  setContact('');
                  setSelectedContact(null);
                }
              }}
            />

            <ContactSelector
              id="lead-contact"
              label="Contact (Optional)"
              companyId={company}
              value={contact}
              selectedContact={selectedContact}
              onChange={(nextContactId, contactObj) => {
                setContact(nextContactId);
                setSelectedContact(contactObj);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="lead-source"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Source
              </label>
              <select
                id="lead-source"
                value={isMarketing ? 'campaign' : source}
                disabled={isMarketing}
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

            <div>
              <label
                htmlFor="lead-value"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Estimated Value (USD)
              </label>
              <input
                id="lead-value"
                type="number"
                min={0}
                step="1"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="lead-campaign"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Campaign ID {isMarketing ? <span className="text-[#991b1b]">*</span> : '(Optional)'}
              </label>
              <input
                id="lead-campaign"
                type="text"
                value={campaign}
                onChange={(e) => setCampaign(e.target.value)}
                placeholder="24-char Campaign ObjectId"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            {canAssignOthers && (
              <div>
                <label
                  htmlFor="lead-assigned-to"
                  className="block text-[13px] font-medium text-ink-primary mb-1"
                >
                  Assign To User ID (Optional)
                </label>
                <input
                  id="lead-assigned-to"
                  type="text"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Defaults to owner/self"
                  className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="lead-notes" className="block text-[13px] font-medium text-ink-primary mb-1">
              Notes
            </label>
            <textarea
              id="lead-notes"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Qualification notes or context..."
              className="w-full px-3 py-2 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
            />
          </div>

          {(validationError || error) && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
            >
              {validationError || error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-9 px-3 rounded-control border border-hairline bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50"
            >
              {isSubmitting ? 'Creating...' : 'Create Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
