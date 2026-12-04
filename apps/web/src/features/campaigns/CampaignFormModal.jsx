import { useEffect, useState } from 'react';
import { COMPANY_SIZES, COMPANY_SIZE_LABELS } from '../companies/companyConstants.js';
import {
  CAMPAIGN_CHANNELS,
  CAMPAIGN_CHANNEL_LABELS,
  formatDateInputValue,
} from './campaignConstants.js';
import { createCampaign, updateCampaign } from './campaignsApi.js';

export function CampaignFormModal({
  isOpen,
  onClose,
  onSaved,
  initialCampaign = null,
}) {
  const isEditing = Boolean(initialCampaign);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [channel, setChannel] = useState('email');
  const [targetLeadCount, setTargetLeadCount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [industry, setIndustry] = useState('');
  const [country, setCountry] = useState('');
  const [minIntentScore, setMinIntentScore] = useState('');
  const [companySizes, setCompanySizes] = useState([]);

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialCampaign?.name || '');
    setDescription(initialCampaign?.description || '');
    setChannel(initialCampaign?.channel || 'email');
    setTargetLeadCount(
      initialCampaign?.targetLeadCount != null ? String(initialCampaign.targetLeadCount) : ''
    );
    setStartDate(formatDateInputValue(initialCampaign?.startDate));
    setEndDate(formatDateInputValue(initialCampaign?.endDate));
    setIndustry(initialCampaign?.audienceCriteria?.industry || '');
    setCountry(initialCampaign?.audienceCriteria?.country || '');
    setMinIntentScore(
      initialCampaign?.audienceCriteria?.minIntentScore != null
        ? String(initialCampaign.audienceCriteria.minIntentScore)
        : ''
    );
    setCompanySizes(initialCampaign?.audienceCriteria?.companySizes || []);
    setFieldErrors({});
    setSubmitError(null);
  }, [isOpen, initialCampaign]);

  if (!isOpen) return null;

  function toggleSize(size) {
    setCompanySizes((prev) =>
      prev.includes(size) ? prev.filter((item) => item !== size) : [...prev, size]
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const errors = {};

    if (!name.trim()) {
      errors.name = 'Campaign name is required.';
    } else if (name.trim().length > 150) {
      errors.name = 'Campaign name must be at most 150 characters.';
    }

    if (targetLeadCount !== '') {
      const parsed = Number(targetLeadCount);
      if (!Number.isInteger(parsed) || parsed < 1) {
        errors.targetLeadCount = 'Target lead count must be a whole number >= 1.';
      }
    }

    if (minIntentScore !== '') {
      const parsedScore = Number(minIntentScore);
      if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        errors['audienceCriteria.minIntentScore'] = 'Min intent score must be between 0 and 100.';
      }
    }

    if (startDate && endDate && endDate < startDate) {
      errors.endDate = 'End date must be on or after start date.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const audienceCriteria = {};
    if (industry.trim()) audienceCriteria.industry = industry.trim();
    if (country.trim()) audienceCriteria.country = country.trim();
    if (minIntentScore !== '') audienceCriteria.minIntentScore = Number(minIntentScore);
    if (companySizes.length > 0) audienceCriteria.companySizes = companySizes;

    const payload = {
      name: name.trim(),
      description: description.trim(),
      channel,
      audienceCriteria,
      targetLeadCount: targetLeadCount !== '' ? Number(targetLeadCount) : null,
      startDate: startDate ? new Date(`${startDate}T00:00:00.000Z`).toISOString() : null,
      endDate: endDate ? new Date(`${endDate}T23:59:59.999Z`).toISOString() : null,
    };

    setIsSubmitting(true);
    setFieldErrors({});
    setSubmitError(null);

    try {
      const saved = isEditing
        ? await updateCampaign(initialCampaign.id || initialCampaign._id, payload)
        : await createCampaign(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (Array.isArray(err?.details) && err.details.length > 0) {
        const mapped = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.message;
        }
        setFieldErrors(mapped);
      }
      setSubmitError(err?.message || 'Unable to save campaign.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-modal border border-hairline bg-surface shadow-popover">
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <h2 id="campaign-modal-title" className="text-[16px] font-semibold text-ink-primary">
            {isEditing ? 'Edit Campaign' : 'New ABM Campaign'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] font-medium text-ink-muted hover:text-ink-primary"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[13px] text-[#991b1b]"
            >
              {submitError}
            </div>
          )}

          <div>
            <label htmlFor="campaign-name" className="block text-[13px] font-medium text-ink-primary mb-1">
              Campaign Name <span className="text-[#991b1b]">*</span>
            </label>
            <input
              id="campaign-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Q2 Jewellery India ABM"
              className="w-full h-9 px-3 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[12px] text-[#991b1b]">{fieldErrors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="campaign-channel"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Channel <span className="text-[#991b1b]">*</span>
              </label>
              <select
                id="campaign-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              >
                {CAMPAIGN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {CAMPAIGN_CHANNEL_LABELS[ch]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="campaign-target-leads"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Target Lead Count
              </label>
              <input
                id="campaign-target-leads"
                type="number"
                min="1"
                step="1"
                value={targetLeadCount}
                onChange={(e) => setTargetLeadCount(e.target.value)}
                placeholder="Optional goal"
                className="w-full h-9 px-3 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
              {fieldErrors.targetLeadCount && (
                <p className="mt-1 text-[12px] text-[#991b1b]">{fieldErrors.targetLeadCount}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="campaign-start-date"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Start Date
              </label>
              <input
                id="campaign-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="campaign-end-date"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                End Date
              </label>
              <input
                id="campaign-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
              {fieldErrors.endDate && (
                <p className="mt-1 text-[12px] text-[#991b1b]">{fieldErrors.endDate}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="campaign-description"
              className="block text-[13px] font-medium text-ink-primary mb-1"
            >
              Description
            </label>
            <textarea
              id="campaign-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Campaign objective, messaging focus, or target segment notes..."
              className="w-full px-3 py-2 rounded-control border border-border-strong bg-surface text-[14px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </div>

          <div className="pt-2 border-t border-hairline space-y-3">
            <p className="text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Audience Criteria (Optional)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="criteria-industry"
                  className="block text-[12px] font-medium text-ink-secondary mb-1"
                >
                  Industry
                </label>
                <input
                  id="criteria-industry"
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g., Jewellery"
                  className="w-full h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="criteria-country"
                  className="block text-[12px] font-medium text-ink-secondary mb-1"
                >
                  Country
                </label>
                <input
                  id="criteria-country"
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="e.g., India"
                  className="w-full h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="criteria-min-intent"
                  className="block text-[12px] font-medium text-ink-secondary mb-1"
                >
                  Min Intent (0–100)
                </label>
                <input
                  id="criteria-min-intent"
                  type="number"
                  min="0"
                  max="100"
                  value={minIntentScore}
                  onChange={(e) => setMinIntentScore(e.target.value)}
                  placeholder="e.g., 60"
                  className="w-full h-9 px-2.5 rounded-control border border-border-strong bg-surface text-[13px] text-ink-primary tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
                {fieldErrors['audienceCriteria.minIntentScore'] && (
                  <p className="mt-1 text-[11.5px] text-[#991b1b]">
                    {fieldErrors['audienceCriteria.minIntentScore']}
                  </p>
                )}
              </div>
            </div>

            <div>
              <span className="block text-[12px] font-medium text-ink-secondary mb-1.5">
                Company Sizes
              </span>
              <div className="flex flex-wrap gap-2">
                {COMPANY_SIZES.map((size) => {
                  const checked = companySizes.includes(size);
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => toggleSize(size)}
                      aria-pressed={checked}
                      className={[
                        'px-2.5 py-1 rounded-control border text-[12px] font-medium transition-colors',
                        checked
                          ? 'border-brand-primary bg-brand-tint text-brand-primary'
                          : 'border-border-strong bg-surface text-ink-secondary hover:bg-subtle',
                      ].join(' ')}
                    >
                      {COMPANY_SIZE_LABELS[size]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-9 px-3.5 rounded-card border border-border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
