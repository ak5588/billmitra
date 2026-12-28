import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader, ErrorState, LoadingState } from '../../../components/ui/FeedbackStates';
import { CustomerForm } from '../components/CustomerForm';
import { customerService } from '../services/customerService';
import type { CustomerDTO, CustomerInput } from '../types';

export const CustomerEditPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<CustomerDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await customerService.getById(id);
      setCustomer(res.customer);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customer.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!id) {
    return <ErrorState message="Invalid customer link." />;
  }

  if (isLoading) {
    return <LoadingState message="Loading customer..." />;
  }

  if (error || !customer) {
    return (
      <div className="space-y-4">
        <ErrorState message={error || 'Customer not found.'} onRetry={() => void load()} />
        <Link to="/customers" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          Back to Customers
        </Link>
      </div>
    );
  }

  if (!customer.active) {
    return (
      <div className="space-y-4 max-w-2xl">
        <PageHeader title={customer.name} subtitle="Archived Customer" />
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-warning)]/40 bg-[var(--bm-warning-soft)] p-5 text-sm text-[var(--bm-warning-text)] space-y-3"
        >
          <p>Archived customers cannot be edited. Restore this customer first to make changes.</p>
          <Link
            to={`/customers/${customer.id}`}
            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--bm-surface)] border border-[var(--bm-border-strong)] text-[var(--bm-text)] font-medium hover:bg-[var(--bm-surface-muted)]"
          >
            Back to Customer Details
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (payload: CustomerInput) => {
    const res = await customerService.update(customer.id, payload);
    navigate(`/customers/${res.customer.id}`, { replace: true });
    return res.customer;
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`Edit ${customer.name}`} subtitle="Update saved customer information." />
      <CustomerForm
        key={`${customer.id}-${customer.revision}-${reloadNonce}`}
        mode="edit"
        initialCustomer={customer}
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/customers/${customer.id}`)}
        onReloadLatest={() => void load()}
      />
    </div>
  );
};
