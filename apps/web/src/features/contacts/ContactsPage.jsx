import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { ArchiveConfirmModal } from '../companies/ArchiveConfirmModal.jsx';
import { CompanySelector } from '../companies/CompanySelector.jsx';
import { ContactFormModal } from './ContactFormModal.jsx';
import {
  archiveContact,
  createContact,
  listContacts,
  setPrimaryContact,
  updateContact,
} from './contactsApi.js';

/**
 * Contacts directory page (`/contacts`).
 */
export function ContactsPage() {
  const { user } = useAuth();
  const canWrite = user?.role !== USER_ROLES.MARKETING_MANAGER;

  const [contacts, setContacts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [companyFilterId, setCompanyFilterId] = useState('');
  const [companyFilterObj, setCompanyFilterObj] = useState(null);
  const [page, setPage] = useState(1);

  // Modals & mutations
  const [formTarget, setFormTarget] = useState(null); // null | { mode: 'create' } | { mode: 'edit', contact }
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [archiveTarget, setArchiveTarget] = useState(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const [primaryPendingId, setPrimaryPendingId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchContacts = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await listContacts({
        search: debouncedSearch,
        company: companyFilterId,
        page,
        limit: 20,
      });
      setContacts(result.contacts);
      setMeta(result.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load contacts. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, companyFilterId, page]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setCompanyFilterId('');
    setCompanyFilterObj(null);
    setPage(1);
  }

  async function handleFormSubmit(payload) {
    setIsSaving(true);
    setFormError('');
    setSuccessMessage('');
    try {
      if (formTarget?.mode === 'edit' && formTarget.contact) {
        const updated = await updateContact(
          formTarget.contact._id || formTarget.contact.id,
          payload
        );
        setSuccessMessage(
          `Contact "${updated?.firstName || payload.firstName} ${updated?.lastName || payload.lastName}" updated.`
        );
      } else {
        const created = await createContact(payload);
        setSuccessMessage(
          `Contact "${created?.firstName || payload.firstName} ${created?.lastName || payload.lastName}" created.`
        );
      }
      setFormTarget(null);
      await fetchContacts();
    } catch (err) {
      setFormError(err?.message || 'Failed to save contact.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSetPrimary(contact) {
    const contactId = contact._id || contact.id;
    setPrimaryPendingId(contactId);
    setError('');
    setSuccessMessage('');
    try {
      await setPrimaryContact(contactId);
      setSuccessMessage(`${contact.firstName} ${contact.lastName} is now the primary contact.`);
      await fetchContacts();
    } catch (err) {
      setError(err?.message || 'Failed to set primary contact.');
    } finally {
      setPrimaryPendingId('');
    }
  }

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    setIsArchiving(true);
    setArchiveError('');
    setSuccessMessage('');
    try {
      await archiveContact(archiveTarget._id || archiveTarget.id);
      setSuccessMessage(`Contact "${archiveTarget.firstName} ${archiveTarget.lastName}" archived.`);
      setArchiveTarget(null);
      await fetchContacts();
    } catch (err) {
      setArchiveError(err?.message || 'Failed to archive contact.');
    } finally {
      setIsArchiving(false);
    }
  }

  const hasActiveFilters = Boolean(debouncedSearch || companyFilterId);
  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Contacts
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Manage account-linked stakeholders and primary points of contact.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setFormTarget({ mode: 'create' });
            }}
            className="h-9 px-3.5 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
          >
            + New Contact
          </button>
        )}
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-card border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-2.5 text-[13px] text-[#065f46]"
        >
          {successMessage}
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-card border border-hairline bg-surface p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
        <div className="md:col-span-6">
          <label htmlFor="contacts-search" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Search Contacts
          </label>
          <input
            id="contacts-search"
            type="search"
            placeholder="Search name, email, or job title..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
          />
        </div>

        <div className="md:col-span-4">
          <CompanySelector
            id="contacts-company-filter"
            label="Filter by Company"
            placeholder="All companies..."
            value={companyFilterId}
            selectedCompany={companyFilterObj}
            onChange={(nextId, obj) => {
              setCompanyFilterId(nextId);
              setCompanyFilterObj(obj);
              setPage(1);
            }}
          />
        </div>

        <div className="md:col-span-2 flex justify-end">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-secondary hover:bg-subtle"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div
          role="status"
          className="rounded-card border border-hairline bg-surface p-8 text-center text-[13px] text-ink-secondary"
        >
          Loading contacts...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-5 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-[13px] text-[#991b1b]">{error}</p>
          <button
            type="button"
            onClick={fetchContacts}
            className="h-8 px-3 rounded-control border border-[#fecaca] bg-surface text-[12.5px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
          >
            Retry
          </button>
        </div>
      ) : contacts.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-8 text-center space-y-2">
          <p className="text-[14px] font-medium text-ink-primary">
            {hasActiveFilters ? 'No contacts match your filters' : 'No contacts found'}
          </p>
          <p className="text-[13px] text-ink-secondary">
            {hasActiveFilters
              ? 'Try adjusting or clearing your search and company filter.'
              : 'Add a stakeholder contact to link them to a target company.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 h-8 px-3 rounded-control border border-strong bg-surface text-[12.5px] font-medium text-ink-primary hover:bg-subtle"
            >
              Reset filters
            </button>
          ) : (
            canWrite && (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setFormTarget({ mode: 'create' });
                }}
                className="mt-2 h-8 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:bg-brand-hover"
              >
                + New Contact
              </button>
            )
          )}
        </div>
      ) : (
        <div className="rounded-card border border-hairline bg-surface overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="h-10 bg-subtle border-b border-hairline text-[12px] font-medium uppercase tracking-[0.04em] text-ink-secondary">
                <th scope="col" className="px-4">
                  Name
                </th>
                <th scope="col" className="px-4">
                  Job Title
                </th>
                <th scope="col" className="px-4">
                  Department
                </th>
                <th scope="col" className="px-4">
                  Email
                </th>
                <th scope="col" className="px-4">
                  Phone
                </th>
                <th scope="col" className="px-4">
                  Company
                </th>
                <th scope="col" className="px-4">
                  Owner
                </th>
                {canWrite && (
                  <th scope="col" className="px-4 text-right">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-[13px]">
              {contacts.map((contact) => {
                const contactId = contact._id || contact.id;
                const companyId = contact.company ? String(contact.company) : '';
                return (
                  <tr key={contactId} className="min-h-[44px] hover:bg-subtle">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink-primary">
                          {contact.firstName} {contact.lastName}
                        </span>
                        {contact.isPrimary && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-control border border-[#a7f3d0] bg-[#ecfdf5] text-[11px] font-medium text-[#065f46]">
                            Primary
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{contact.jobTitle || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{contact.department || '—'}</td>
                    <td className="px-4 py-2.5 text-ink-primary">{contact.email}</td>
                    <td className="px-4 py-2.5 text-ink-secondary tabular-nums">
                      {contact.phone || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      {companyId ? (
                        <Link
                          to={`/companies/${companyId}`}
                          className="font-medium text-brand-primary hover:underline"
                        >
                          {contact.companySummary?.name || 'View Company'}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {contact.ownerUser?.name || String(contact.owner)}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        {!contact.isPrimary && (
                          <button
                            type="button"
                            disabled={primaryPendingId === contactId}
                            onClick={() => handleSetPrimary(contact)}
                            className="text-[12.5px] font-medium text-brand-primary hover:underline disabled:opacity-50"
                          >
                            {primaryPendingId === contactId ? 'Setting...' : 'Set Primary'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setFormTarget({ mode: 'edit', contact });
                          }}
                          className="text-[12.5px] font-medium text-ink-secondary hover:text-ink-primary"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setArchiveError('');
                            setArchiveTarget(contact);
                          }}
                          className="text-[12.5px] font-medium text-[#991b1b] hover:underline"
                        >
                          Archive
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!isLoading && !error && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-secondary">
          <span className="tabular-nums">
            Showing {startIndex}–{endIndex} of {meta.total} contacts
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-control border border-strong bg-surface text-ink-primary disabled:opacity-50"
            >
              Prev
            </button>
            <span className="tabular-nums px-2">
              Page {meta.page} / {meta.totalPages}
            </span>
            <button
              type="button"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              className="h-8 px-3 rounded-control border border-strong bg-surface text-ink-primary disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {formTarget && (
        <ContactFormModal
          user={user}
          initialContact={formTarget.mode === 'edit' ? formTarget.contact : null}
          isSubmitting={isSaving}
          error={formError}
          onClose={() => setFormTarget(null)}
          onSubmit={handleFormSubmit}
        />
      )}

      {archiveTarget && (
        <ArchiveConfirmModal
          title="Archive Contact"
          description={`Archive "${archiveTarget.firstName} ${archiveTarget.lastName}"? Historical lead references will be preserved.`}
          confirmLabel="Archive Contact"
          isSubmitting={isArchiving}
          error={archiveError}
          onClose={() => setArchiveTarget(null)}
          onConfirm={handleArchiveConfirm}
        />
      )}
    </div>
  );
}
