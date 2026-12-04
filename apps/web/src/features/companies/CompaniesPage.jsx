import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { USER_ROLES } from '../auth/roles.js';
import { ArchiveConfirmModal } from './ArchiveConfirmModal.jsx';
import { archiveCompany, createCompany, listCompanies, updateCompany } from './companiesApi.js';
import {
  COMPANY_SIZES,
  COMPANY_SIZE_LABELS,
  COMPANY_STATUSES,
  COMPANY_STATUS_LABELS,
  COMPANY_STATUS_STYLES,
  INTENT_LEVEL_LABELS,
  INTENT_LEVEL_STYLES,
  formatShortDate,
} from './companyConstants.js';
import { CompanyFormModal } from './CompanyFormModal.jsx';

/**
 * Companies list & account discovery page (`/companies`).
 */
export function CompaniesPage() {
  const { user } = useAuth();
  const canCreateOrEdit = user?.role !== USER_ROLES.MARKETING_MANAGER;
  const canArchive =
    user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.SALES_MANAGER;

  const [companies, setCompanies] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Filters & sorting
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [minIntentFilter, setMinIntentFilter] = useState('');
  const [sort, setSort] = useState('-intentScore');
  const [page, setPage] = useState(1);

  // Modals
  const [formTarget, setFormTarget] = useState(null); // null | { mode: 'create' } | { mode: 'edit', company }
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [archiveTarget, setArchiveTarget] = useState(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCompanies = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await listCompanies({
        search: debouncedSearch,
        industry: industryFilter.trim(),
        country: countryFilter.trim(),
        status: statusFilter,
        companySize: sizeFilter,
        minIntent: minIntentFilter,
        sort,
        page,
        limit: 20,
      });
      setCompanies(result.companies);
      setMeta(result.meta);
    } catch (err) {
      setError(err?.message || 'Unable to load companies. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [
    debouncedSearch,
    industryFilter,
    countryFilter,
    statusFilter,
    sizeFilter,
    minIntentFilter,
    sort,
    page,
  ]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setIndustryFilter('');
    setCountryFilter('');
    setStatusFilter('');
    setSizeFilter('');
    setMinIntentFilter('');
    setSort('-intentScore');
    setPage(1);
  }

  function handleSortToggle(field) {
    setPage(1);
    setSort((prev) => (prev === `-${field}` ? field : `-${field}`));
  }

  async function handleFormSubmit(payload) {
    setIsSaving(true);
    setFormError('');
    setSuccessMessage('');
    try {
      if (formTarget?.mode === 'edit' && formTarget.company) {
        const updated = await updateCompany(
          formTarget.company._id || formTarget.company.id,
          payload
        );
        setSuccessMessage(`Company "${updated?.name || payload.name}" updated.`);
      } else {
        const created = await createCompany(payload);
        setSuccessMessage(`Company "${created?.name || payload.name}" created.`);
      }
      setFormTarget(null);
      await fetchCompanies();
    } catch (err) {
      setFormError(err?.message || 'Failed to save company.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    setIsArchiving(true);
    setArchiveError('');
    setSuccessMessage('');
    try {
      await archiveCompany(archiveTarget._id || archiveTarget.id);
      setSuccessMessage(`Company "${archiveTarget.name}" archived.`);
      setArchiveTarget(null);
      await fetchCompanies();
    } catch (err) {
      setArchiveError(err?.message || 'Failed to archive company.');
    } finally {
      setIsArchiving(false);
    }
  }

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      industryFilter.trim() ||
      countryFilter.trim() ||
      statusFilter ||
      sizeFilter ||
      minIntentFilter
  );

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
            Companies
          </h1>
          <p className="text-[13px] text-ink-secondary">
            Manage target B2B accounts, ownership, and firmographic profiles.
          </p>
        </div>

        {canCreateOrEdit && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setFormTarget({ mode: 'create' });
            }}
            className="h-9 px-3.5 rounded-control bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover"
          >
            + New Company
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
      <div className="rounded-card border border-hairline bg-surface p-3 flex flex-wrap items-center gap-2.5">
        <input
          type="search"
          aria-label="Search companies"
          placeholder="Search name or domain..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="h-9 flex-1 min-w-[200px] px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        />

        <input
          type="text"
          aria-label="Filter by industry"
          placeholder="Industry..."
          value={industryFilter}
          onChange={(e) => {
            setIndustryFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 w-36 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        />

        <input
          type="text"
          aria-label="Filter by country"
          placeholder="Country..."
          value={countryFilter}
          onChange={(e) => {
            setCountryFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 w-32 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        />

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-2.5 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        >
          <option value="">All Statuses</option>
          {COMPANY_STATUSES.map((st) => (
            <option key={st} value={st}>
              {COMPANY_STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by company size"
          value={sizeFilter}
          onChange={(e) => {
            setSizeFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-2.5 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        >
          <option value="">All Sizes</option>
          {COMPANY_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {COMPANY_SIZE_LABELS[sz]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by minimum intent"
          value={minIntentFilter}
          onChange={(e) => {
            setMinIntentFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-2.5 rounded-control border border-strong bg-surface text-[13px] text-ink-primary"
        >
          <option value="">All Intent</option>
          <option value="40">Medium (40+)</option>
          <option value="70">High (70+)</option>
        </select>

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

      {/* Main Content */}
      {isLoading ? (
        <div
          role="status"
          className="rounded-card border border-hairline bg-surface p-8 text-center text-[13px] text-ink-secondary"
        >
          Loading companies...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-card border border-[#fecaca] bg-[#fef2f2] p-5 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-[13px] text-[#991b1b]">{error}</p>
          <button
            type="button"
            onClick={fetchCompanies}
            className="h-8 px-3 rounded-control border border-[#fecaca] bg-surface text-[12.5px] font-medium text-[#991b1b] hover:bg-[#fef2f2]"
          >
            Retry
          </button>
        </div>
      ) : companies.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-8 text-center space-y-2">
          <p className="text-[14px] font-medium text-ink-primary">
            {hasActiveFilters ? 'No companies match your filters' : 'No companies yet'}
          </p>
          <p className="text-[13px] text-ink-secondary">
            {hasActiveFilters
              ? 'Try adjusting or clearing your search and filter criteria.'
              : 'Create your first target company to start tracking accounts and contacts.'}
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
            canCreateOrEdit && (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setFormTarget({ mode: 'create' });
                }}
                className="mt-2 h-8 px-3 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:bg-brand-hover"
              >
                + New Company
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
                  <button
                    type="button"
                    onClick={() => handleSortToggle('name')}
                    className="font-medium uppercase tracking-[0.04em] hover:text-ink-primary"
                  >
                    Company {sort === 'name' ? '↑' : sort === '-name' ? '↓' : ''}
                  </button>
                </th>
                <th scope="col" className="px-4">
                  Industry
                </th>
                <th scope="col" className="px-4">
                  Country
                </th>
                <th scope="col" className="px-4">
                  Size
                </th>
                <th scope="col" className="px-4">
                  Status
                </th>
                <th scope="col" className="px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('intentScore')}
                    className="font-medium uppercase tracking-[0.04em] hover:text-ink-primary"
                  >
                    Intent {sort === 'intentScore' ? '↑' : sort === '-intentScore' ? '↓' : ''}
                  </button>
                </th>
                <th scope="col" className="px-4">
                  Owner
                </th>
                <th scope="col" className="px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('lastActivityAt')}
                    className="font-medium uppercase tracking-[0.04em] hover:text-ink-primary"
                  >
                    Last Activity{' '}
                    {sort === 'lastActivityAt' ? '↑' : sort === '-lastActivityAt' ? '↓' : ''}
                  </button>
                </th>
                <th scope="col" className="px-4 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-[13px]">
              {companies.map((company) => {
                const companyId = company._id || company.id;
                const intentLevel = company.intentLevel || 'low';
                const intentStyle = INTENT_LEVEL_STYLES[intentLevel] || INTENT_LEVEL_STYLES.low;
                const intentScore = Number(company.intentScore ?? 0);
                return (
                  <tr key={companyId} className="min-h-[44px] hover:bg-subtle">
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/companies/${companyId}`}
                        className="font-medium text-ink-primary hover:text-brand-primary"
                      >
                        {company.name}
                      </Link>
                      {company.domain && (
                        <p className="text-[12px] text-ink-muted">{company.domain}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{company.industry}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{company.country}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {COMPANY_SIZE_LABELS[company.companySize] || company.companySize}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-control border text-[12px] font-medium ${
                          COMPANY_STATUS_STYLES[company.status] || COMPANY_STATUS_STYLES.prospect
                        }`}
                      >
                        {COMPANY_STATUS_LABELS[company.status] || company.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex flex-col items-end gap-1">
                        <span className="tabular-nums font-medium text-ink-primary">
                          {intentScore}/100{' '}
                          <span className="text-[11.5px] font-normal text-ink-muted">
                            ({INTENT_LEVEL_LABELS[intentLevel]})
                          </span>
                        </span>
                        <div className="w-20 h-1 rounded-full bg-hairline overflow-hidden">
                          <div
                            className={`h-full ${intentStyle.bar}`}
                            style={{ width: `${Math.min(100, Math.max(0, intentScore))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {company.ownerUser?.name || String(company.owner)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-muted">
                      {formatShortDate(company.lastActivityAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                      <Link
                        to={`/companies/${companyId}`}
                        className="text-[12.5px] font-medium text-brand-primary hover:underline"
                      >
                        View
                      </Link>
                      {canCreateOrEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setFormTarget({ mode: 'edit', company });
                          }}
                          className="text-[12.5px] font-medium text-ink-secondary hover:text-ink-primary"
                        >
                          Edit
                        </button>
                      )}
                      {canArchive && (
                        <button
                          type="button"
                          onClick={() => {
                            setArchiveError('');
                            setArchiveTarget(company);
                          }}
                          className="text-[12.5px] font-medium text-[#991b1b] hover:underline"
                        >
                          Archive
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      {!isLoading && !error && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-secondary">
          <span className="tabular-nums">
            Showing {startIndex}–{endIndex} of {meta.total} companies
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
        <CompanyFormModal
          user={user}
          initialCompany={formTarget.mode === 'edit' ? formTarget.company : null}
          isSubmitting={isSaving}
          error={formError}
          onClose={() => setFormTarget(null)}
          onSubmit={handleFormSubmit}
        />
      )}

      {archiveTarget && (
        <ArchiveConfirmModal
          title="Archive Company"
          description={`Archive "${archiveTarget.name}"? It will be hidden from active lists and new contact/lead creation, while historical leads and contacts are preserved.`}
          confirmLabel="Archive Company"
          isSubmitting={isArchiving}
          error={archiveError}
          onClose={() => setArchiveTarget(null)}
          onConfirm={handleArchiveConfirm}
        />
      )}
    </div>
  );
}
