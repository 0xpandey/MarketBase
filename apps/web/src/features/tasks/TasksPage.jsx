import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { TaskFormModal } from './TaskFormModal.jsx';
import {
  PRIORITY_BADGE_CLASSES,
  PRIORITY_LABELS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  TASK_STATUSES,
  formatDueDate,
} from './taskConstants.js';
import {
  completeTask,
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from './tasksApi.js';

const QUEUE_TABS = [
  { id: 'all', label: 'All Open & Completed' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'dueSoon', label: 'Due Soon' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

/**
 * CRM Tasks Work Queue page (`/tasks`) with Overdue, Due Soon, Upcoming, and Completed buckets,
 * search/filters, create/edit modal, and task completion.
 */
export function TasksPage() {
  const { user } = useAuth();
  const isTaskAuthorized =
    user?.role === USER_ROLES.ADMIN ||
    user?.role === USER_ROLES.SALES_MANAGER ||
    user?.role === USER_ROLES.SALES_REP;
  const canFilterByAssignee =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [busyTaskId, setBusyTaskId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryParams = useMemo(() => {
    const params = { page, limit: 20, sort: 'dueDate' };
    if (debouncedSearch) params.search = debouncedSearch;
    if (priorityFilter) params.priority = priorityFilter;
    if (canFilterByAssignee && assignedToFilter.trim()) {
      params.assignedTo = assignedToFilter.trim();
    }
    if (activeTab === 'overdue') {
      params.overdue = true;
    } else if (activeTab === 'dueSoon') {
      params.dueSoon = true;
    } else if (activeTab === 'completed') {
      params.status = TASK_STATUSES.COMPLETED;
    }
    return params;
  }, [activeTab, debouncedSearch, priorityFilter, assignedToFilter, canFilterByAssignee, page]);

  const loadTasks = useCallback(async () => {
    if (!isTaskAuthorized) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const result = await listTasks(queryParams);
      setTasks(result.tasks);
      setMeta(result.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load tasks.');
    } finally {
      setIsLoading(false);
    }
  }, [isTaskAuthorized, queryParams]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  if (!isTaskAuthorized) {
    return (
      <div className="bg-surface border border-hairline rounded-card p-6">
        <h1 className="text-[18px] font-semibold text-ink-primary">Access Restricted</h1>
        <p className="mt-1 text-[13.5px] text-ink-secondary">
          Sales Tasks are available only to Admins, Sales Managers, and Sales Representatives.
        </p>
      </div>
    );
  }

  const visibleTasks = useMemo(() => {
    if (activeTab !== 'upcoming') {
      return tasks;
    }
    return tasks.filter(
      (task) =>
        task.status !== TASK_STATUSES.COMPLETED && !task.isOverdue && !task.isDueSoon
    );
  }, [tasks, activeTab]);

  async function handleModalSubmit(payload) {
    setIsSubmitting(true);
    setModalError('');
    setSuccessMessage('');
    try {
      if (editingTask?._id) {
        await updateTask(editingTask._id, payload);
        setSuccessMessage('Task updated.');
      } else {
        await createTask(payload);
        setSuccessMessage('Task created.');
      }
      setModalOpen(false);
      setEditingTask(null);
      await loadTasks();
    } catch (err) {
      setModalError(err?.message || 'Unable to save task.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleComplete(taskId) {
    setBusyTaskId(taskId);
    setError('');
    setSuccessMessage('');
    try {
      await completeTask(taskId);
      setSuccessMessage('Task marked as completed.');
      await loadTasks();
    } catch (err) {
      setError(err?.message || 'Unable to complete task.');
    } finally {
      setBusyTaskId('');
    }
  }

  async function handleDelete(taskId) {
    setBusyTaskId(taskId);
    setError('');
    setSuccessMessage('');
    try {
      await deleteTask(taskId);
      setSuccessMessage('Task removed.');
      await loadTasks();
    } catch (err) {
      setError(err?.message || 'Unable to remove task.');
    } finally {
      setBusyTaskId('');
    }
  }

  function canDeleteTask(task) {
    if (canFilterByAssignee) return true;
    return String(task.createdBy) === String(user?.id);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Tasks Work Queue
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-secondary">
            Follow-up actions linked to target Companies and Leads.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingTask(null);
            setModalError('');
            setModalOpen(true);
          }}
          className="h-9 px-4 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:opacity-95 self-start"
        >
          New Task
        </button>
      </div>

      {/* Queue Tabs */}
      <div
        role="tablist"
        aria-label="Task queue buckets"
        className="flex flex-wrap items-center gap-1.5 bg-surface border border-hairline rounded-card p-2"
      >
        {QUEUE_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
              }}
              className={`h-8 px-3 rounded-control text-[13px] font-medium transition-colors ${
                isSelected
                  ? 'bg-brand-tint text-brand-primary font-semibold'
                  : 'text-ink-secondary hover:bg-subtle hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-surface border border-hairline rounded-card p-3.5">
        <div>
          <label htmlFor="tasks-search" className="sr-only">
            Search tasks
          </label>
          <input
            id="tasks-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title or description..."
            className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          />
        </div>

        <div>
          <label htmlFor="tasks-priority-filter" className="sr-only">
            Filter by priority
          </label>
          <select
            id="tasks-priority-filter"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          >
            <option value="">All Priorities</option>
            {Object.entries(PRIORITY_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {canFilterByAssignee && (
          <div>
            <label htmlFor="tasks-assignee-filter" className="sr-only">
              Filter by assigned user ID
            </label>
            <input
              id="tasks-assignee-filter"
              type="text"
              value={assignedToFilter}
              onChange={(e) => {
                setAssignedToFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by Assigned User ID..."
              className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary font-mono"
            />
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[13px] text-[#991b1b] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadTasks}
            className="px-2.5 py-1 rounded-control border border-[#fca5a5] bg-white text-[12px] font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {successMessage}
        </div>
      )}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading tasks"
          className="bg-surface border border-hairline rounded-card p-4 space-y-3 animate-pulse"
        >
          <div className="h-12 bg-subtle rounded" />
          <div className="h-12 bg-subtle rounded" />
          <div className="h-12 bg-subtle rounded" />
        </div>
      ) : visibleTasks.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-card p-8 text-center">
          <p className="text-[14px] font-medium text-ink-primary">No tasks in this view</p>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Create a follow-up task or switch queue tabs to view other items.
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-hairline rounded-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-subtle/60 text-[12px] font-semibold uppercase tracking-[0.03em] text-ink-secondary">
                <th scope="col" className="px-4 py-3">Task</th>
                <th scope="col" className="px-4 py-3">Linked Record</th>
                <th scope="col" className="px-4 py-3">Priority</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Due Date</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-[13px]">
              {visibleTasks.map((task) => {
                const taskId = String(task._id);
                const isBusy = busyTaskId === taskId;
                return (
                  <tr key={taskId} className="hover:bg-subtle/40">
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-ink-primary">{task.title}</p>
                      {task.description && (
                        <p className="mt-0.5 text-[12.5px] text-ink-secondary line-clamp-2">
                          {task.description}
                        </p>
                      )}
                      {task.assignedToSummary?.name && (
                        <p className="mt-1 text-[11.5px] text-ink-muted">
                          Assignee: {task.assignedToSummary.name}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top space-y-1">
                      {task.company && (
                        <div>
                          <Link
                            to={`/companies/${task.company}`}
                            className="text-[12.5px] font-medium text-brand-primary hover:underline"
                          >
                            {task.companySummary?.name || 'View Company'}
                          </Link>
                        </div>
                      )}
                      {task.lead && (
                        <div>
                          <Link
                            to={`/leads/${task.lead}`}
                            className="text-[12.5px] font-medium text-ink-secondary hover:text-brand-primary hover:underline"
                          >
                            {task.leadSummary?.title || 'View Lead'}
                          </Link>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-control border text-[11.5px] font-medium ${
                          PRIORITY_BADGE_CLASSES[task.priority] || ''
                        }`}
                      >
                        {PRIORITY_LABELS[task.priority] || task.priority}
                      </span>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-control border text-[11.5px] font-medium ${
                            STATUS_BADGE_CLASSES[task.status] || ''
                          }`}
                        >
                          {STATUS_LABELS[task.status] || task.status}
                        </span>
                        {task.isOverdue && (
                          <span className="inline-flex px-2 py-0.5 rounded-control border border-[#fecaca] bg-[#fef2f2] text-[11px] font-semibold text-[#991b1b]">
                            Overdue
                          </span>
                        )}
                        {!task.isOverdue && task.isDueSoon && (
                          <span className="inline-flex px-2 py-0.5 rounded-control border border-[#fde68a] bg-[#fffbeb] text-[11px] font-semibold text-[#92400e]">
                            Due Soon
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top tabular-nums text-ink-secondary whitespace-nowrap">
                      {formatDueDate(task.dueDate)}
                    </td>

                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {task.status !== TASK_STATUSES.COMPLETED && (
                          <button
                            type="button"
                            onClick={() => handleComplete(taskId)}
                            disabled={isBusy}
                            className="h-7 px-2.5 rounded-control bg-brand-primary text-white text-[12px] font-medium hover:opacity-95 disabled:opacity-60"
                          >
                            Complete
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(task);
                            setModalError('');
                            setModalOpen(true);
                          }}
                          disabled={isBusy}
                          className="h-7 px-2.5 rounded-control border border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle disabled:opacity-60"
                        >
                          Edit
                        </button>
                        {canDeleteTask(task) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(taskId)}
                            disabled={isBusy}
                            className="h-7 px-2.5 rounded-control border border-[#fecaca] bg-[#fef2f2] text-[12px] font-medium text-[#991b1b] hover:opacity-90 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-ink-secondary">
          <span className="tabular-nums">
            Page {meta.page} of {meta.totalPages} ({meta.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-control border border-strong bg-surface disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 px-3 rounded-control border border-strong bg-surface disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {modalOpen && (
        <TaskFormModal
          user={user}
          initialTask={editingTask}
          isSubmitting={isSubmitting}
          error={modalError}
          onClose={() => {
            setModalOpen(false);
            setEditingTask(null);
          }}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  );
}
