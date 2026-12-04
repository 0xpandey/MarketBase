import { useState } from 'react';
import { USER_ROLES } from '../auth/roles.js';
import {
  COMPANY_SIZES,
  COMPANY_SIZE_LABELS,
  COMPANY_STATUSES,
  COMPANY_STATUS_LABELS,
  OBJECT_ID_REGEX,
} from './companyConstants.js';

/**
 * Modal for creating or editing a B2B Company record.
 */
export function CompanyFormModal({
  user,
  initialCompany = null,
  isSubmitting = false,
  error = '',
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(initialCompany);
  const canReassignOwner =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [name, setName] = useState(initialCompany?.name || '');
  const [industry, setIndustry] = useState(initialCompany?.industry || '');
  const [country, setCountry] = useState(initialCompany?.country || '');
  const [companySize, setCompanySize] = useState(initialCompany?.companySize || 'medium');
  const [status, setStatus] = useState(initialCompany?.status || 'prospect');
  const [domain, setDomain] = useState(initialCompany?.domain || '');
  const [website, setWebsite] = useState(initialCompany?.website || '');
  const [city, setCity] = useState(initialCompany?.city || '');
  const [location, setLocation] = useState(initialCompany?.location || '');
  const [employeeCount, setEmployeeCount] = useState(
    initialCompany?.employeeCount !== undefined ? String(initialCompany.employeeCount) : ''
  );
  const [annualRevenue, setAnnualRevenue] = useState(
    initialCompany?.annualRevenue !== undefined ? String(initialCompany.annualRevenue) : ''
  );
  const [owner, setOwner] = useState(
    initialCompany?.owner ? String(initialCompany.owner) : ''
  );
  const [validationError, setValidationError] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    const trimmedName = name.trim();
    const trimmedIndustry = industry.trim();
    const trimmedCountry = country.trim();

    if (!trimmedName) {
      setValidationError('Company name is required.');
      return;
    }
    if (!trimmedIndustry) {
      setValidationError('Industry is required.');
      return;
    }
    if (!trimmedCountry) {
      setValidationError('Country is required.');
      return;
    }

    const trimmedWebsite = website.trim();
    if (trimmedWebsite) {
      try {
        const parsed = new URL(trimmedWebsite);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setValidationError('Website must start with http:// or https://.');
          return;
        }
      } catch {
        setValidationError('Website must be a valid URL (e.g., https://example.com).');
        return;
      }
    }

    const trimmedOwner = owner.trim();
    if (canReassignOwner && trimmedOwner && !OBJECT_ID_REGEX.test(trimmedOwner)) {
      setValidationError('Owner User ID must be a valid 24-character ObjectId.');
      return;
    }

    const payload = {
      name: trimmedName,
      industry: trimmedIndustry,
      country: trimmedCountry,
      companySize,
      status,
    };

    const trimmedDomain = domain.trim().toLowerCase();
    if (trimmedDomain) {
      payload.domain = trimmedDomain;
    } else if (isEditing && initialCompany?.domain) {
      payload.domain = null;
    }

    if (trimmedWebsite) {
      payload.website = trimmedWebsite;
    } else if (isEditing && initialCompany?.website) {
      payload.website = null;
    }

    if (city.trim()) {
      payload.city = city.trim();
    } else if (isEditing && initialCompany?.city) {
      payload.city = null;
    }

    if (location.trim()) {
      payload.location = location.trim();
    } else if (isEditing && initialCompany?.location) {
      payload.location = null;
    }

    if (employeeCount.trim() !== '') {
      const parsedEmp = Number(employeeCount);
      if (!Number.isInteger(parsedEmp) || parsedEmp < 1) {
        setValidationError('Employee count must be a whole number >= 1.');
        return;
      }
      payload.employeeCount = parsedEmp;
    } else if (isEditing && initialCompany?.employeeCount !== undefined) {
      payload.employeeCount = null;
    }

    if (annualRevenue.trim() !== '') {
      const parsedRev = Number(annualRevenue);
      if (!Number.isFinite(parsedRev) || parsedRev < 0) {
        setValidationError('Annual revenue must be a number >= 0.');
        return;
      }
      payload.annualRevenue = parsedRev;
    } else if (isEditing && initialCompany?.annualRevenue !== undefined) {
      payload.annualRevenue = null;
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
      aria-labelledby="company-form-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-xl rounded-modal border border-hairline bg-surface p-5 shadow-popover max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2
            id="company-form-modal-title"
            className="text-[16px] leading-[22px] font-semibold text-ink-primary"
          >
            {isEditing ? 'Edit Company' : 'New Company'}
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
          <div>
            <label htmlFor="company-name" className="block text-[13px] font-medium text-ink-primary mb-1">
              Company Name <span className="text-[#991b1b]">*</span>
            </label>
            <input
              id="company-name"
              type="text"
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Aura Jewels Pvt Ltd"
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="company-industry"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Industry <span className="text-[#991b1b]">*</span>
              </label>
              <input
                id="company-industry"
                type="text"
                maxLength={100}
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g., Jewellery"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="company-country"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Country <span className="text-[#991b1b]">*</span>
              </label>
              <input
                id="company-country"
                type="text"
                maxLength={100}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g., India"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="company-size"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Company Size <span className="text-[#991b1b]">*</span>
              </label>
              <select
                id="company-size"
                value={companySize}
                onChange={(e) => setCompanySize(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              >
                {COMPANY_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {COMPANY_SIZE_LABELS[size]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="company-status"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Status
              </label>
              <select
                id="company-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              >
                {COMPANY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {COMPANY_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="company-domain"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Domain
              </label>
              <input
                id="company-domain"
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="e.g., aurajewels.com"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="company-website"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Website
              </label>
              <input
                id="company-website"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://aurajewels.com"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="company-city"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                City
              </label>
              <input
                id="company-city"
                type="text"
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Mumbai"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label
                htmlFor="company-location"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Location / Address
              </label>
              <input
                id="company-location"
                type="text"
                maxLength={150}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., BKC, Mumbai"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="company-employees"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Employee Count
              </label>
              <input
                id="company-employees"
                type="number"
                min={1}
                step="1"
                value={employeeCount}
                onChange={(e) => setEmployeeCount(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="company-revenue"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Annual Revenue (USD)
              </label>
              <input
                id="company-revenue"
                type="number"
                min={0}
                step="1"
                value={annualRevenue}
                onChange={(e) => setAnnualRevenue(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary tabular-nums"
              />
            </div>
          </div>

          {canReassignOwner && (
            <div>
              <label
                htmlFor="company-owner"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Owner User ID (Optional — defaults to current user)
              </label>
              <input
                id="company-owner"
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="24-char Sales Rep / Manager User ID"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>
          )}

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
                  : 'Create Company'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
