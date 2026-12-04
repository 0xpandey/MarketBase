import { useState } from 'react';
import { USER_ROLES } from '../auth/roles.js';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import {
  OBJECT_ID_REGEX,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  toDateTimeLocalValue,
} from './taskConstants.js';

/**
 * Create / Edit Task modal enforcing at least one linked Company or Lead
 * and role-aware assignee controls.
 */
export function TaskFormModal({
  user,
  initialTask = null,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(initialTask?._id);
  const canAssignOthers =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [title, setTitle] = useState(initialTask?.title || '');
  const [description, setDescription] = useState(initialTask?.description || '');
  const [companyId, setCompanyId] = useState(
    initialTask?.company ? String(initialTask.company) : ''
  );
  const [selectedCompany, setSelectedCompany] = useState(
    initialTask?.companySummary || null
  );
  const [leadId, setLeadId] = useState(initialTask?.lead ? String(initialTask.lead) : '');
  const [dueDateLocal, setDueDateLocal] = useState(
    toDateTimeLocalValue(initialTask?.dueDate)
  );
  const [priority, setPriority] = useState(initialTask?.priority || TASK_PRIORITIES.MEDIUM);
  const [status, setStatus] = useState(initialTask?.status || TASK_STATUSES.PENDING);
  const [assignedTo, setAssignedTo] = useState(
    initialTask?.assignedTo ? String(initialTask.assignedTo) : ''
  );
  const [validationError, setValidationError] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Task title is required.');
      return;
    }

    const trimmedCompany = companyId.trim();
    const trimmedLead = leadId.trim();

    if (!trimmedCompany && !trimmedLead) {
      setValidationError('Please link at least one Company or Lead.');
      return;
    }
    if (trimmedCompany && !OBJECT_ID_REGEX.test(trimmedCompany)) {
      setValidationError('Company must be a valid 24-character ObjectId.');
      return;
    }
    if (trimmedLead && !OBJECT_ID_REGEX.test(trimmedLead)) {
      setValidationError('Lead ID must be a valid 24-character ObjectId.');
      return;
    }

    if (!dueDateLocal) {
      setValidationError('Due date is required.');
      return;
    }
    const parsedDue = new Date(dueDateLocal);
    if (Number.isNaN(parsedDue.getTime())) {
      setValidationError('Please enter a valid due date.');
      return;
    }

    const trimmedAssignedTo = assignedTo.trim();
    if (canAssignOthers && trimmedAssignedTo && !OBJECT_ID_REGEX.test(trimmedAssignedTo)) {
      setValidationError('Assigned User ID must be a valid 24-character ObjectId.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      description: description.trim(),
      company: trimmedCompany || null,
      lead: trimmedLead || null,
      dueDate: parsedDue.toISOString(),
      priority,
    };

    if (canAssignOthers && trimmedAssignedTo) {
      payload.assignedTo = trimmedAssignedTo;
    }
    if (isEditing) {
      payload.status = status;
    }

    onSubmit(payload);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/40 p-4"
    >
      <div className="w-full max-w-lg rounded-card border border-hairline bg-surface shadow-popover">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 id="task-modal-title" className="text-[16px] font-semibold text-ink-primary">
            {isEditing ? 'Edit Task' : 'Create Follow-Up Task'}
          </h2>
          <button
            type="button"
            aria-label="Close task modal"
            onClick={onClose}
            className="h-8 w-8 rounded-control text-ink-secondary hover:bg-subtle"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {(validationError || error) && (
            <div
              role="alert"
              className="rounded-control border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[13px] text-[#991b1b]"
            >
              {validationError || error}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block text-[12.5px] font-medium text-ink-primary mb-1">
              Title <span className="text-[#dc2626]">*</span>
            </label>
            <input
              id="task-title"
              type="text"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Follow up on pricing proposal"
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
            />
          </div>

          <div>
            <label htmlFor="task-description" className="block text-[12.5px] font-medium text-ink-primary mb-1">
              Description
            </label>
            <textarea
              id="task-description"
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional context or next steps"
              className="w-full px-3 py-2 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
            />
          </div>

          <div>
            <label className="block text-[12.5px] font-medium text-ink-primary mb-1">
              Linked Company (Company or Lead required)
            </label>
            <CompanySelector
              value={companyId}
              selectedCompany={selectedCompany}
              onChange={(id, companyObj) => {
                setCompanyId(id || '');
                setSelectedCompany(companyObj || null);
              }}
              placeholder="Search active companies..."
            />
          </div>

          <div>
            <label htmlFor="task-lead-id" className="block text-[12.5px] font-medium text-ink-primary mb-1">
              Linked Lead ID (optional if Company selected)
            </label>
            <input
              id="task-lead-id"
              type="text"
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
              placeholder="24-character Lead ObjectId"
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-due-date" className="block text-[12.5px] font-medium text-ink-primary mb-1">
                Due Date <span className="text-[#dc2626]">*</span>
              </label>
              <input
                id="task-due-date"
                type="datetime-local"
                value={dueDateLocal}
                onChange={(e) => setDueDateLocal(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              />
            </div>

            <div>
              <label htmlFor="task-priority" className="block text-[12.5px] font-medium text-ink-primary mb-1">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              >
                {Object.entries(PRIORITY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isEditing && (
            <div>
              <label htmlFor="task-status" className="block text-[12.5px] font-medium text-ink-primary mb-1">
                Status
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
              >
                {Object.entries(STATUS_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canAssignOthers && (
            <div>
              <label htmlFor="task-assigned-to" className="block text-[12.5px] font-medium text-ink-primary mb-1">
                Assign To User ID (defaults to you)
              </label>
              <input
                id="task-assigned-to"
                type="text"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="Optional 24-character User ObjectId"
                className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary font-mono"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-control border border-strong bg-surface text-[13px] font-medium text-ink-primary hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
