import { useEffect, useState } from 'react';
import { ALLOWED_TRANSITIONS, STAGE_LABELS } from './leadConstants.js';
import { LeadStageBadge } from './LeadStageBadge.jsx';

/**
 * Modal for transitioning a lead to one of its backend-allowed next pipeline stages.
 */
export function LeadTransitionModal({ lead, isSubmitting, error, onClose, onConfirm }) {
  const allowedNext = ALLOWED_TRANSITIONS[lead?.status] || [];
  const [selectedStage, setSelectedStage] = useState(allowedNext[0] || '');
  const [lostReason, setLostReason] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setSelectedStage(allowedNext[0] || '');
    setLostReason('');
    setValidationError('');
  }, [lead?._id, lead?.status]);

  if (!lead) return null;

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    if (!selectedStage) {
      setValidationError('Please select a target stage.');
      return;
    }

    if (selectedStage === 'lost') {
      const trimmed = lostReason.trim();
      if (!trimmed) {
        setValidationError('Lost reason is required when marking a lead as lost.');
        return;
      }
      if (trimmed.length > 300) {
        setValidationError('Lost reason must be at most 300 characters.');
        return;
      }
      onConfirm({ status: selectedStage, lostReason: trimmed });
      return;
    }

    onConfirm({ status: selectedStage });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transition-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/30 p-4"
    >
      <div className="w-full max-w-md rounded-modal border border-hairline bg-surface p-5 shadow-popover">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="transition-modal-title"
              className="text-[16px] leading-[22px] font-semibold text-ink-primary"
            >
              Advance Lead Stage
            </h2>
            <p className="mt-1 text-[13px] text-ink-secondary">{lead.title}</p>
          </div>
          <LeadStageBadge status={lead.status} />
        </div>

        {allowedNext.length === 0 ? (
          <div className="mt-4">
            <p className="text-[13px] text-ink-secondary">
              This lead is in terminal stage <strong>{STAGE_LABELS[lead.status]}</strong> and
              cannot transition further.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3 rounded-control border border-hairline bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="target-stage-select"
                className="block text-[13px] font-medium text-ink-primary mb-1"
              >
                Next Stage
              </label>
              <select
                id="target-stage-select"
                value={selectedStage}
                onChange={(e) => {
                  setSelectedStage(e.target.value);
                  setValidationError('');
                }}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              >
                {allowedNext.map((stage) => (
                  <option key={stage} value={stage}>
                    {STAGE_LABELS[stage]}
                  </option>
                ))}
              </select>
            </div>

            {selectedStage === 'lost' && (
              <div>
                <label
                  htmlFor="lost-reason-input"
                  className="block text-[13px] font-medium text-ink-primary mb-1"
                >
                  Lost Reason <span className="text-[#991b1b]">*</span>
                </label>
                <textarea
                  id="lost-reason-input"
                  rows={3}
                  maxLength={300}
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  placeholder="e.g., Selected competitor ERP due to timeline"
                  className="w-full px-3 py-2 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
                />
              </div>
            )}

            {selectedStage === 'converted' && (
              <p className="rounded-control border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-2 text-[12px] text-[#065f46]">
                Converting this lead stamps the conversion timestamp and updates any linked campaign
                enrollment to Converted.
              </p>
            )}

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
                {isSubmitting ? 'Updating...' : 'Confirm Transition'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
