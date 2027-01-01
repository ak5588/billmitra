import React from 'react';
import { SearchIcon } from '../../../components/ui/Icons';
import { Button } from '../../../components/ui/Button';
import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';
import {
  buildFinancialYearOptions,
  type DocumentHistoryQueryParams,
  type HistoryDateField,
  type HistorySortOrder,
} from '../types';

interface DocumentHistoryFiltersProps {
  query: DocumentHistoryQueryParams;
  searchInput: string;
  onSearchChange: (val: string) => void;
  onChange: (patch: Partial<DocumentHistoryQueryParams>) => void;
  onReset: () => void;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-2.5 py-2 text-xs sm:text-sm text-[var(--bm-text)]';
const LABEL_CLASS = 'block text-[11px] font-medium text-[var(--bm-text-muted)] mb-1';

const FY_OPTIONS = buildFinancialYearOptions();

export const DocumentHistoryFilters: React.FC<DocumentHistoryFiltersProps> = ({
  query,
  searchInput,
  onSearchChange,
  onChange,
  onReset,
}) => {
  const hasActiveFilters =
    query.type !== 'all' ||
    query.status !== 'all' ||
    query.q.trim() !== '' ||
    query.dateField !== 'updatedAt' ||
    query.from !== '' ||
    query.to !== '' ||
    query.financialYear !== '' ||
    query.sort !== 'newest';

  return (
    <div className="p-4 border-b border-[var(--bm-border)] space-y-3">
      {/* Row 1: Type, Status, Search */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-5">
          <label htmlFor="hist-search" className={LABEL_CLASS}>
            Search (Number or Customer)
          </label>
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="hist-search"
              type="search"
              maxLength={100}
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Document number or customer snapshot name..."
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="hist-type" className={LABEL_CLASS}>
            Document Type
          </label>
          <select
            id="hist-type"
            value={query.type}
            onChange={(e) => onChange({ type: e.target.value as 'all' | DocumentType })}
            className={INPUT_CLASS}
          >
            <option value="all">All Types</option>
            <option value="invoice">Invoices</option>
            <option value="quotation">Quotations</option>
            <option value="challan">Delivery Challans</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="hist-status" className={LABEL_CLASS}>
            Lifecycle Status
          </label>
          <select
            id="hist-status"
            value={query.status}
            onChange={(e) => onChange({ status: e.target.value as 'all' | DocumentStatus })}
            className={INPUT_CLASS}
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="issuance_pending">Issuance Pending</option>
            <option value="issued">Issued</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="hist-sort" className={LABEL_CLASS}>
            Order
          </label>
          <select
            id="hist-sort"
            value={query.sort}
            onChange={(e) => onChange({ sort: e.target.value as HistorySortOrder })}
            className={INPUT_CLASS}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {/* Row 2: Explicit Date Field, FY, From, To, Clear */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-3">
          <label htmlFor="hist-date-field" className={LABEL_CLASS}>
            Filter &amp; Sort Date Field
          </label>
          <select
            id="hist-date-field"
            value={query.dateField}
            onChange={(e) => onChange({ dateField: e.target.value as HistoryDateField })}
            className={INPUT_CLASS}
          >
            <option value="updatedAt">Last Updated Date</option>
            <option value="createdAt">Created Date</option>
            <option value="documentDate">Official Issuance Date (Issued Only)</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="hist-fy" className={LABEL_CLASS}>
            Financial Year
          </label>
          <select
            id="hist-fy"
            value={query.financialYear}
            onChange={(e) => onChange({ financialYear: e.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">All Years</option>
            {FY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="hist-from" className={LABEL_CLASS}>
            From Date (Inclusive)
          </label>
          <input
            id="hist-from"
            type="date"
            value={query.from}
            onChange={(e) => onChange({ from: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="hist-to" className={LABEL_CLASS}>
            To Date (Inclusive)
          </label>
          <input
            id="hist-to"
            type="date"
            value={query.to}
            onChange={(e) => onChange({ to: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>

        <div className="lg:col-span-1 flex lg:justify-end">
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={onReset} className="w-full lg:w-auto">
              Reset
            </Button>
          )}
        </div>
      </div>

      {query.dateField === 'documentDate' && (
        <p className="text-[11px] text-[var(--bm-text-muted)]">
          Showing only records with an official issuance date. Drafts and pending documents do not have an official date.
        </p>
      )}
    </div>
  );
};
