import React, { useEffect, useRef, useState } from 'react';
import { itemService } from '../../items/services/itemService';
import type { ItemDTO } from '../../items/types';
import type { ItemType } from '../../../constants/master';
import { PlusIcon, SearchIcon } from '../../../components/ui/Icons';

interface CatalogItemSearchProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectItem: (item: ItemDTO) => void;
  onAddManual: (initialName: string) => void;
  onQuickCreate: (initialName: string) => void;
}

export const CatalogItemSearch: React.FC<CatalogItemSearchProps> = ({
  inputRef,
  onSelectItem,
  onAddManual,
  onQuickCreate,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ItemType | 'all'>('all');
  const [results, setResults] = useState<ItemDTO[]>([]);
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
        const res = await itemService.list({
          page: 1,
          limit: 10,
          q: query.trim(),
          type: typeFilter,
          status: 'active',
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setResults(res.items);
          setActiveIdx(0);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Item search failed.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, typeFilter]);

  const handleSelect = (item: ItemDTO) => {
    onSelectItem(item);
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
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            id="inv-item-search"
            type="text"
            role="combobox"
            aria-label="Search catalog items"
            aria-expanded={open}
            aria-controls="inv-item-listbox"
            autoComplete="off"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search saved item / service / job-work (name or code)... Alt+I"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)]"
          />
        </div>

        <select
          aria-label="Filter catalog item type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as ItemType | 'all');
            setOpen(true);
          }}
          className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-3 py-2 text-sm text-[var(--bm-text)] shrink-0"
        >
          <option value="all">All Types</option>
          <option value="product">Products</option>
          <option value="service">Services</option>
          <option value="job_work">Job Work</option>
        </select>
      </div>

      {open && (
        <div
          id="inv-item-listbox"
          role="listbox"
          className="absolute z-30 mt-1 w-full rounded-xl border border-[var(--bm-border-strong)] bg-[var(--bm-surface-elevated)] shadow-lg overflow-hidden"
        >
          {error ? (
            <p className="p-3 text-xs text-[var(--bm-danger-text)]">{error}</p>
          ) : isLoading ? (
            <p className="p-3 text-xs text-[var(--bm-text-muted)]">Searching catalog...</p>
          ) : results.length === 0 ? (
            <p className="p-3 text-xs text-[var(--bm-text-muted)]">
              No active items match &ldquo;{query.trim() || 'your filter'}&rdquo;.
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--bm-border)]">
              {results.map((it, idx) => (
                <li key={it.id} role="option" aria-selected={idx === activeIdx}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => handleSelect(it)}
                    className={`w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 ${
                      idx === activeIdx
                        ? 'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]'
                        : 'hover:bg-[var(--bm-surface-muted)] text-[var(--bm-text)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{it.name}</p>
                      <p className="text-xs opacity-75 truncate">
                        {[
                          it.type.replace('_', ' '),
                          it.code ? `Code: ${it.code}` : '',
                          it.unit ? `Unit: ${it.unit}` : '',
                          it.defaultGstRate ? `GST ${it.defaultGstRate}%` : '',
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold shrink-0">
                      {it.defaultRate !== null ? `₹${it.defaultRate}` : '—'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col sm:flex-row border-t border-[var(--bm-border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--bm-border)] bg-[var(--bm-surface)]">
            <button
              type="button"
              onClick={() => {
                const name = query.trim();
                setQuery('');
                setOpen(false);
                onAddManual(name);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)]"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Add manual line
            </button>
            <button
              type="button"
              onClick={() => {
                const name = query.trim();
                setOpen(false);
                onQuickCreate(name);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[var(--bm-primary)] hover:bg-[var(--bm-surface-muted)]"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Quick-create catalog item
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
