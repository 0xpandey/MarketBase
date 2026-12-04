import { useState } from 'react';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import { OBJECT_ID_REGEX } from '../companies/companyConstants.js';
import { ContactSelector } from '../contacts/ContactSelector.jsx';

/**
 * Modal for linking and verifying an existing valid Company (and optional Contact)
 * onto an unverified enquiry Lead.
 */
export function LinkVerifyCompanyModal({
  lead,
  isSubmitting = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const [companyId, setCompanyId] = useState(lead?.company ? String(lead.company) : '');
  const [selectedCompany, setSelectedCompany] = useState(lead?.companySummary || null);
  const [contactId, setContactId] = useState(lead?.contact ? String(lead.contact) : '');
  const [selectedContact, setSelectedContact] = useState(lead?.contactSummary || null);
  const [validationError, setValidationError] = useState('');

  function handleCompanyChange(nextCompanyId, companyObj) {
    setCompanyId(nextCompanyId);
    setSelectedCompany(companyObj);
    if (String(nextCompanyId) !== String(companyId)) {
      setContactId('');
      setSelectedContact(null);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    if (!OBJECT_ID_REGEX.test(companyId)) {
      setValidationError('Please select an active, verified company.');
      return;
    }

    const payload = {
      company: companyId,
      contact: contactId || null,
    };

    onConfirm(payload);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-verify-company-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-md rounded-modal border border-hairline bg-surface p-5 shadow-popover space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="link-verify-company-title"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            Link &amp; Verify Company
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[13px] text-ink-muted hover:text-ink-primary"
          >
            Close
          </button>
        </div>

        <div className="rounded-control border border-hairline bg-subtle p-3 text-[12.5px] space-y-1">
          <p className="font-medium text-ink-primary">{lead?.title}</p>
          {lead?.enquiryCompanyName && (
            <p className="text-ink-secondary">
              Reported enquiry company:{' '}
              <span className="font-medium text-ink-primary">{lead.enquiryCompanyName}</span>
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <CompanySelector
            id="link-verify-company-selector"
            label="Verified Company"
            required
            value={companyId}
            selectedCompany={selectedCompany}
            onChange={handleCompanyChange}
          />

          <ContactSelector
            id="link-verify-contact-selector"
            label="Contact (Optional)"
            companyId={companyId}
            value={contactId}
            selectedContact={selectedContact}
            onChange={(nextId, contactObj) => {
              setContactId(nextId);
              setSelectedContact(contactObj);
            }}
          />

          {(validationError || error) && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
            >
              {validationError || error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-9 px-3.5 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50"
            >
              {isSubmitting ? 'Linking...' : 'Link & Verify'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
