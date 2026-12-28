import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { customerService } from '../services/customerService';
import type { CustomerDTO, MasterPagination } from '../types';
import type { MasterStatusFilter } from '../../../constants/master';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '../../../components/ui/FeedbackStates';
import { Pagination } from '../../../components/ui/Pagination';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PlusIcon, SearchIcon } from '../../../components/ui/Icons';

const STATUS_OPTIONS: Array<{ value: MasterStatusFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
];

export const CustomerListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const rawStatus = searchParams.get('status') || 'active';
  const status: MasterStatusFilter =
    rawStatus === 'archived' || rawStatus === 'all' ? rawStatus : 'active';
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [customers, setCustomers] = useState<CustomerDTO[]>([]);
  const [pagination, setPagination] = useState<MasterPagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<CustomerDTO | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  const updateParams = useCallback(
    (next: { q?: string; status?: MasterStatusFilter; page?: number }) => {
      const sp = new URLSearchParams();
      const qVal = next.q !== undefined ? next.q : urlQ;
      const statusVal = next.status !== undefined ? next.status : status;
      const pageVal = next.page !== undefined ? next.page : 1;
      if (qVal.trim()) sp.set('q', qVal.trim());
      if (statusVal !== 'active') sp.set('status', statusVal);
      if (pageVal > 1) sp.set('page', String(pageVal));
      setSearchParams(sp, { replace: true });
    },
    [setSearchParams, status, urlQ]
  );

  // Debounce search text into URL query param.
  useEffect(() => {
    if (searchInput.trim() === urlQ.trim()) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: searchInput, page: 1 });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQ, updateParams]);

  const loadCustomers = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    try {
      const res = await customerService.list({
        q: urlQ,
        status,
        page,
        limit: 20,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setCustomers(res.items);
      setPagination(res.pagination);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [urlQ, status, page]);

  useEffect(() => {
    void loadCustomers();
    return () => abortRef.current?.abort();
  }, [loadCustomers]);

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || isUpdatingStatus) return;
    const nextStatus = statusTarget.active ? 'archived' : 'active';
    setIsUpdatingStatus(true);
    setError(null);
    try {
      await customerService.updateStatus(statusTarget.id, nextStatus, statusTarget.revision);
      setStatusTarget(null);
      if (customers.length === 1 && page > 1 && status !== 'all') {
        updateParams({ page: page - 1 });
      } else {
        await loadCustomers();
      }
    } catch (err) {
      setStatusTarget(null);
      setError(err instanceof Error ? err.message : 'Failed to update customer status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        subtitle="Manage reusable customer details for future invoices, quotations, and challans."
        actions={
          <Button onClick={() => navigate('/customers/new')}>
            <PlusIcon className="w-4 h-4" />
            Add Customer
          </Button>
        }
      />

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by prefix: name, contact person, mobile, GSTIN, or email..."
              aria-label="Search customers"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="customer-status-filter" className="text-xs font-medium text-[var(--bm-text-muted)]">
              Status
            </label>
            <select
              id="customer-status-filter"
              value={status}
              onChange={(e) => updateParams({ status: e.target.value as MasterStatusFilter, page: 1 })}
              className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="p-4">
            <ErrorState message={error} onRetry={() => void loadCustomers()} />
          </div>
        )}

        {isLoading ? (
          <LoadingState message="Loading customers..." />
        ) : customers.length === 0 ? (
          <EmptyState
            title={urlQ ? 'No matching customers' : status === 'archived' ? 'No archived customers' : 'No customers yet'}
            description={
              urlQ
                ? 'Try a different starting name, mobile number, GSTIN, or email.'
                : status === 'archived'
                  ? 'Archived customers will appear here when you archive active records.'
                  : 'Create your first customer to reuse details in future business documents.'
            }
            action={
              !urlQ && status !== 'archived' ? (
                <Button onClick={() => navigate('/customers/new')}>
                  <PlusIcon className="w-4 h-4" />
                  Add Customer
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">City / State</th>
                    <th className="px-4 py-3">GSTIN</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {customers.map((customer) => (
                    <tr key={customer.id} className="hover:bg-[var(--bm-surface-muted)]/50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/customers/${customer.id}`}
                          className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)]"
                        >
                          {customer.name}
                        </Link>
                        {customer.contactPerson && (
                          <p className="text-xs text-[var(--bm-text-muted)]">
                            {customer.contactPerson}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--bm-text-secondary)]">
                        <p>{customer.phone || '—'}</p>
                        {customer.email && (
                          <p className="text-xs text-[var(--bm-text-muted)] truncate max-w-[200px]">
                            {customer.email}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--bm-text-secondary)]">
                        {[customer.billingAddress.city, customer.billingAddress.state]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--bm-text-secondary)]">
                        {customer.gstin || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={customer.active ? 'Active' : 'Archived'}
                          tone={customer.active ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={`/customers/${customer.id}`}
                            className="text-xs font-medium text-[var(--bm-primary)] hover:underline"
                          >
                            View
                          </Link>
                          {customer.active && (
                            <Link
                              to={`/customers/${customer.id}/edit`}
                              className="text-xs font-medium text-[var(--bm-text-secondary)] hover:text-[var(--bm-text)] hover:underline"
                            >
                              Edit
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => setStatusTarget(customer)}
                            className={`text-xs font-medium hover:underline ${
                              customer.active
                                ? 'text-[var(--bm-danger-text)]'
                                : 'text-[var(--bm-success-text)]'
                            }`}
                          >
                            {customer.active ? 'Archive' : 'Restore'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {customers.map((customer) => (
                <li key={customer.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/customers/${customer.id}`}
                        className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)] block truncate"
                      >
                        {customer.name}
                      </Link>
                      <p className="text-xs text-[var(--bm-text-muted)]">
                        {customer.phone || customer.email || 'No contact recorded'}
                      </p>
                    </div>
                    <StatusBadge
                      label={customer.active ? 'Active' : 'Archived'}
                      tone={customer.active ? 'success' : 'neutral'}
                    />
                  </div>
                  {(customer.gstin || customer.billingAddress.city) && (
                    <p className="text-xs text-[var(--bm-text-secondary)]">
                      {[customer.billingAddress.city, customer.gstin].filter(Boolean).join(' • ')}
                    </p>
                  )}
                  <div className="flex items-center gap-4 pt-1">
                    <Link
                      to={`/customers/${customer.id}`}
                      className="text-xs font-medium text-[var(--bm-primary)]"
                    >
                      View
                    </Link>
                    {customer.active && (
                      <Link
                        to={`/customers/${customer.id}/edit`}
                        className="text-xs font-medium text-[var(--bm-text-secondary)]"
                      >
                        Edit
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setStatusTarget(customer)}
                      className={`text-xs font-medium ${
                        customer.active
                          ? 'text-[var(--bm-danger-text)]'
                          : 'text-[var(--bm-success-text)]'
                      }`}
                    >
                      {customer.active ? 'Archive' : 'Restore'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <Pagination
              page={pagination.page}
              hasMore={pagination.page < pagination.totalPages}
              total={pagination.total}
              onPageChange={(nextPage) => updateParams({ page: nextPage })}
            />
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.active ? 'Archive Customer?' : 'Restore Customer?'}
        description={
          statusTarget?.active
            ? `Archive "${statusTarget.name}"? Archived customers cannot be edited until restored and are excluded from the default active list.`
            : `Restore "${statusTarget?.name}" back to the active customers list?`
        }
        confirmLabel={statusTarget?.active ? 'Archive' : 'Restore'}
        variant={statusTarget?.active ? 'danger' : 'primary'}
        isBusy={isUpdatingStatus}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void handleConfirmStatusChange()}
      />
    </div>
  );
};
