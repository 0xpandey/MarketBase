import { useCallback, useEffect, useRef, useState } from 'react';
import { listContacts } from './contactsApi.js';

/**
 * Searchable, keyboard-accessible Contact selector filtered by the selected Company.
 */
export function ContactSelector({
  id = 'contact-selector',
  label = 'Contact (Optional)',
  required = false,
  companyId = '',
  value = '',
  selectedContact = null,
  onChange,
  disabled = false,
  placeholder = 'Search contacts by name or email...',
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
  const [resolvedContact, setResolvedContact] = useState(selectedContact);

  useEffect(() => {
    if (selectedContact) {
      setResolvedContact(selectedContact);
    } else if (!value) {
      setResolvedContact(null);
    }
  }, [selectedContact, value]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadContacts = useCallback(async () => {
    if (!isOpen || disabled || !companyId) return;
    setIsLoading(true);
    setFetchError('');
    try {
      const result = await listContacts({
        company: companyId,
        search: debouncedSearch || undefined,
        limit: 20,
      });
      setOptions(result.contacts || []);
      setActiveIndex(-1);
    } catch (err) {
      setFetchError(err?.message || 'Failed to load contacts.');
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, disabled, companyId, debouncedSearch]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleSelect(contact) {
    const contactId = String(contact._id || contact.id);
    setResolvedContact(contact);
    setSearchTerm('');
    setIsOpen(false);
    onChange?.(contactId, contact);
  }

  function handleClear() {
    setResolvedContact(null);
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

  const isSelectorDisabled = disabled || !companyId;
  const matchedInOptions = options.find((c) => String(c._id || c.id) === String(value));
  const displayContact = resolvedContact || matchedInOptions;

  const displayName = displayContact
    ? `${displayContact.firstName || ''} ${displayContact.lastName || ''}`.trim()
    : '';

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label htmlFor={id} className="block text-[13px] font-medium text-ink-primary mb-1">
          {label} {required && <span className="text-[#991b1b]">*</span>}
        </label>
      )}

      {!companyId ? (
        <input
          id={id}
          type="text"
          disabled
          value=""
          placeholder="Select a company first"
          className="w-full h-9 px-3 rounded-control border border-strong bg-subtle text-[13px] text-ink-muted"
        />
      ) : value && displayContact && !isOpen ? (
        <div className="flex items-center justify-between gap-2 h-9 px-3 rounded-control border border-strong bg-surface">
          <button
            id={id}
            type="button"
            disabled={isSelectorDisabled}
            onClick={() => setIsOpen(true)}
            className="flex-1 text-left truncate text-[13px] text-ink-primary disabled:opacity-60"
          >
            <span className="font-medium">{displayName}</span>
            {displayContact.email && (
              <span className="ml-1.5 text-[12px] text-ink-muted">({displayContact.email})</span>
            )}
          </button>
          {!isSelectorDisabled && (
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
          disabled={isSelectorDisabled}
          value={searchTerm}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={displayName || placeholder}
          className="w-full h-9 px-3 rounded-control border border-strong bg-surface text-[13px] text-ink-primary disabled:bg-subtle"
        />
      )}

      {isOpen && !isSelectorDisabled && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`${label} options`}
          className="absolute z-40 mt-1 w-full max-h-56 overflow-y-auto rounded-control border border-hairline bg-surface shadow-popover"
        >
          {isLoading ? (
            <div className="px-3 py-2.5 text-[12.5px] text-ink-muted">Loading contacts...</div>
          ) : fetchError ? (
            <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-[12.5px] text-[#991b1b]">
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={loadContacts}
                className="font-medium underline hover:no-underline"
              >
                Retry
              </button>
            </div>
          ) : options.length === 0 ? (
            <div className="px-3 py-2.5 text-[12.5px] text-ink-muted">
              No contacts found for this company.
            </div>
          ) : (
            options.map((contact, idx) => {
              const cId = String(contact._id || contact.id);
              const isSelected = cId === String(value);
              const isActive = idx === activeIndex;
              const fullName = `${contact.firstName} ${contact.lastName}`.trim();
              return (
                <button
                  key={cId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(contact)}
                  className={`w-full text-left px-3 py-2 text-[13px] flex items-center justify-between gap-2 border-b last:border-b-0 border-hairline ${
                    isActive || isSelected
                      ? 'bg-brand-tint text-brand-primary'
                      : 'hover:bg-subtle text-ink-primary'
                  }`}
                >
                  <span className="truncate font-medium">
                    {fullName}
                    {contact.isPrimary && (
                      <span className="ml-1.5 text-[11px] font-medium text-brand-primary">
                        (Primary)
                      </span>
                    )}
                  </span>
                  <span className="text-[12px] text-ink-muted shrink-0">{contact.email}</span>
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
