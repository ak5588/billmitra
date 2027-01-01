import React, { useEffect, useRef, useState } from 'react';
import { customerService } from '../../customers/services/customerService';
import type { CustomerDTO } from '../../customers/types';
import { SearchIcon, PlusIcon } from '../../../components/ui/Icons';

interface CustomerSearchProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectCustomer: (customer: CustomerDTO) => void;
  onQuickCreate: (initialName: string) => void;
}

export const CustomerSearch: React.FC<CustomerSearchProps> = ({
  inputRef,
  onSelectCustomer,
  onQuickCreate,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CustomerDTO[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await customerService.list({
          page: 1,
          limit: 8,
          q: query.trim(),
          status: 'active',
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setResults(res.items);
          setActiveIdx(0);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Customer search failed.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const handleSelect = (customer: CustomerDTO) => {
    onSelectCustomer(customer);
    setQuery('');
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        setOpen(false);
      }
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((idx) => (results.length > 0 ? (idx + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((idx) => (results.length > 0 ? (idx - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      handleSelect(results[activeIdx]);
    }
  };

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-0">
      <label htmlFor="inv-customer-search" className="sr-only">
        Search active customers
      </label>
      <div className="relative">
        <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id="inv-customer-search"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="inv-customer-listbox"
          autoComplete="off"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search customer (name, phone, GSTIN, contact)... Alt+C"
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)]"
        />
      </div>

      {open && (
        <div
          id="inv-customer-listbox"
          role="listbox"
          className="absolute z-30 mt-1 w-full rounded-xl border border-[var(--bm-border-strong)] bg-[var(--bm-surface-elevated)] shadow-lg overflow-hidden"
        >
          {error ? (
            <p className="p-3 text-xs text-[var(--bm-danger-text)]">{error}</p>
          ) : isLoading ? (
            <p className="p-3 text-xs text-[var(--bm-text-muted)]">Searching customers...</p>
          ) : results.length === 0 ? (
            <p className="p-3 text-xs text-[var(--bm-text-muted)]">
              No active customers match &ldquo;{query.trim() || 'your search'}&rdquo;.
            </p>
          ) : (
            <ul className="max-h-60 overflow-y-auto divide-y divide-[var(--bm-border)]">
              {results.map((c, idx) => (
                <li key={c.id} role="option" aria-selected={idx === activeIdx}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => handleSelect(c)}
                    className={`w-full text-left px-3 py-2.5 text-sm transition-colors ${
                      idx === activeIdx
                        ? 'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]'
                        : 'hover:bg-[var(--bm-surface-muted)] text-[var(--bm-text)]'
                    }`}
                  >
                    <p className="font-medium truncate">{c.name}</p>
                    <p className="text-xs opacity-75 truncate">
                      {[c.contactPerson, c.phone, c.gstin].filter(Boolean).join(' • ') ||
                        c.billingAddress?.city ||
                        'Saved customer'}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => {
              const name = query.trim();
              setOpen(false);
              onQuickCreate(name);
            }}
            className="w-full flex items-center gap-2 px-3 py-2.5 text-xs font-semibold text-[var(--bm-primary)] border-t border-[var(--bm-border)] bg-[var(--bm-surface)] hover:bg-[var(--bm-surface-muted)]"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Quick-create reusable customer{query.trim() ? ` "${query.trim()}"` : ''}
          </button>
        </div>
      )}
    </div>
  );
};
