import { useCallback, useEffect, useRef, useState } from 'react';
import { listCompanies } from './companiesApi.js';

/**
 * Searchable, keyboard-accessible Company selector backed by `/api/v1/companies`.
 * Excludes archived companies and respects backend RBAC/ownership scoping.
 */
export function CompanySelector({
  id = 'company-selector',
  label = 'Company',
  required = false,
  value = '',
  selectedCompany = null,
  onChange,
  disabled = false,
  placeholder = 'Search companies by name or domain...',
  allowClear = true,
  error = '',
}) {
  const containerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [options, setOptions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [resolvedCompany, setResolvedCompany] = useState(selectedCompany);

  useEffect(() => {
    if (selectedCompany) {
      setResolvedCompany(selectedCompany);
    } else if (!value) {
      setResolvedCompany(null);
    }
  }, [selectedCompany, value]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadCompanies = useCallback(async () => {
    if (!isOpen || disabled) return;
    setIsLoading(true);
    setFetchError('');
    try {
      const result = await listCompanies({
        search: debouncedSearch || undefined,
        limit: 20,
        sort: 'name',
      });
      setOptions(result.companies || []);
      setActiveIndex(-1);
    } catch (err) {
      setFetchError(err?.message || 'Failed to load companies.');
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, disabled, debouncedSearch]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleSelect(company) {
    const companyId = String(company._id || company.id);
    setResolvedCompany(company);
    setSearchTerm('');
    setIsOpen(false);
    onChange?.(companyId, company);
  }

  function handleClear() {
    setResolvedCompany(null);
    setSearchTerm('');
    onChange?.('', null);
  }

  function handleKeyDown(e) {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'Escape') {
      setIsOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (options.length === 0 ? -1 : (prev + 1) % options.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        options.length === 0 ? -1 : prev <= 0 ? options.length - 1 : prev - 1
      );
    } else if (e.key === 'Enter' && activeIndex >= 0 && options[activeIndex]) {
      e.preventDefault();
      handleSelect(options[activeIndex]);
    }
  }

  const matchedInOptions = options.find((c) => String(c._id || c.id) === String(value));
  const displayCompany = resolvedCompany || matchedInOptions;

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label htmlFor={id} className="block text-[13px] font-medium text-ink-primary mb-1">
          {label} {required && <span className="text-[#991b1b]">*</span>}
        </label>
      )}

      {value && displayCompany && !isOpen ? (
        <div className="flex items-center justify-between gap-2 h-9 px-3 rounded-control border border-strong bg-surface">
          <button
            id={id}
            type="button"
            disabled={disabled}
            onClick={() => setIsOpen(true)}
            className="flex-1 text-left truncate text-[13px] text-ink-primary disabled:opacity-60"
          >
            <span className="font-medium">{displayCompany.name}</span>
            {displayCompany.domain && (
              <span className="ml-1.5 text-[12px] text-ink-muted">({displayCompany.domain})</span>
            )}
          </button>
          {allowClear && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear ${label}`}
              className="text-[12px] text-ink-muted hover:text-ink-primary"
            >
              Clear
            </button>
          )}
        </div>
      ) : (
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          disabled={disabled}
          value={searchTerm}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={displayCompany ? displayCompany.name : placeholder}
          className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
        />
      )}

      {isOpen && !disabled && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`${label} options`}
          className="absolute z-40 mt-1 w-full max-h-56 overflow-y-auto rounded-control border border-hairline bg-surface shadow-popover"
        >
          {isLoading ? (
            <div className="px-3 py-2.5 text-[12.5px] text-ink-muted">Loading companies...</div>
          ) : fetchError ? (
            <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-[12.5px] text-[#991b1b]">
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={loadCompanies}
                className="font-medium underline hover:no-underline"
              >
                Retry
              </button>
            </div>
          ) : options.length === 0 ? (
            <div className="px-3 py-2.5 text-[12.5px] text-ink-muted">
              No active companies found.
            </div>
          ) : (
            options.map((company, idx) => {
              const cId = String(company._id || company.id);
              const isSelected = cId === String(value);
              const isActive = idx === activeIndex;
              return (
                <button
                  key={cId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(company)}
                  className={`w-full text-left px-3 py-2 text-[13px] flex items-center justify-between gap-2 border-b last:border-b-0 border-hairline ${
                    isActive || isSelected
                      ? 'bg-brand-tint text-brand-primary'
                      : 'hover:bg-subtle text-ink-primary'
                  }`}
                >
                  <span className="truncate font-medium">{company.name}</span>
                  {company.domain && (
                    <span className="text-[12px] text-ink-muted shrink-0">{company.domain}</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {error && <p className="mt-1 text-[12px] text-[#991b1b]">{error}</p>}
    </div>
  );
}
