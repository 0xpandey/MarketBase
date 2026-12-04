import { useState } from 'react';
import { USER_ROLES } from '../auth/roles.js';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import { OBJECT_ID_REGEX } from '../companies/companyConstants.js';

/**
 * Modal for creating or editing a Contact linked to a Company.
 */
export function ContactFormModal({
  user,
  initialContact = null,
  lockedCompany = null,
  isSubmitting = false,
  error = '',
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(initialContact);
  const canReassignOwner =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [companyId, setCompanyId] = useState(
    lockedCompany
      ? String(lockedCompany._id || lockedCompany.id)
      : initialContact?.company
        ? String(initialContact.company)
        : ''
  );
  const [selectedCompany, setSelectedCompany] = useState(
    lockedCompany || initialContact?.companySummary || null
  );
  const [firstName, setFirstName] = useState(initialContact?.firstName || '');
  const [lastName, setLastName] = useState(initialContact?.lastName || '');
  const [email, setEmail] = useState(initialContact?.email || '');
  const [phone, setPhone] = useState(initialContact?.phone || '');
  const [jobTitle, setJobTitle] = useState(initialContact?.jobTitle || '');
  const [department, setDepartment] = useState(initialContact?.department || '');
  const [isPrimary, setIsPrimary] = useState(Boolean(initialContact?.isPrimary));
  const [owner, setOwner] = useState(
    initialContact?.owner ? String(initialContact.owner) : ''
  );
  const [validationError, setValidationError] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    if (!isEditing && !OBJECT_ID_REGEX.test(companyId)) {
      setValidationError('Please select an active company.');
      return;
    }

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedFirst) {
      setValidationError('First name is required.');
      return;
    }
    if (!trimmedLast) {
      setValidationError('Last name is required.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setValidationError('A valid email address is required.');
      return;
    }

    const trimmedOwner = owner.trim();
    if (canReassignOwner && trimmedOwner && !OBJECT_ID_REGEX.test(trimmedOwner)) {
      setValidationError('Owner User ID must be a valid 24-character ObjectId.');
      return;
    }

    const payload = {
      firstName: trimmedFirst,
      lastName: trimmedLast,
      email: trimmedEmail,
      isPrimary,
    };

    if (!isEditing) {
      payload.company = companyId;
    }

    if (phone.trim()) {
      payload.phone = phone.trim();
    } else if (isEditing && initialContact?.phone) {
      payload.phone = null;
    }

    if (jobTitle.trim()) {
      payload.jobTitle = jobTitle.trim();
    } else if (isEditing && initialContact?.jobTitle) {
      payload.jobTitle = null;
    }

    if (department.trim()) {
      payload.department = department.trim();
    } else if (isEditing && initialContact?.department) {
      payload.department = null;
    }

    if (canReassignOwner && trimmedOwner) {
      payload.owner = trimmedOwner;
    }

    onSubmit(payload);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-form-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-lg rounded-modal border border-hairline bg-surface p-5 shadow-popover max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2
            id="contact-form-modal-title"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            {isEditing ? 'Edit Contact' : 'New Contact'}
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <CompanySelector
            id="contact-company"
            label="Company"
            required
            disabled={isEditing || Boolean(lockedCompany)}
            allowClear={!isEditing && !lockedCompany}
            value={companyId}
            selectedCompany={selectedCompany}
            onChange={(nextId, companyObj) => {
              setCompanyId(nextId);
              setSelectedCompany(companyObj);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="contact-first-name"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                First Name <span className="text-[#991b1b]">*</span>
              </label>
              <input
                id="contact-first-name"
                type="text"
                maxLength={100}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="contact-last-name"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Last Name <span className="text-[#991b1b]">*</span>
              </label>
              <input
                id="contact-last-name"
                type="text"
                maxLength={100}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="contact-email"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Email <span className="text-[#991b1b]">*</span>
              </label>
              <input
                id="contact-email"
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@company.com"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="contact-phone"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Phone
              </label>
              <input
                id="contact-phone"
                type="text"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="contact-job-title"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Job Title
              </label>
              <input
                id="contact-job-title"
                type="text"
                maxLength={120}
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g., VP Operations"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="contact-department"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Department
              </label>
              <input
                id="contact-department"
                type="text"
                maxLength={100}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g., Operations"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          {canReassignOwner && (
            <div>
              <label
                htmlFor="contact-owner"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Owner User ID (Optional)
              </label>
              <input
                id="contact-owner"
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Defaults to company owner"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-[13px] text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
              className="rounded border-strong"
            />
            <span>Set as Primary Contact for this Company</span>
          </label>

          {(validationError || error) && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#991b1b]"
            >
              {validationError || error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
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
              {isSubmitting
                ? isEditing
                  ? 'Saving...'
                  : 'Creating...'
                : isEditing
                  ? 'Save Changes'
                  : 'Create Contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
