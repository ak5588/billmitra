import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { customerService } from '../services/customerService';
import type { CustomerDTO, MasterAddress } from '../types';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';

function formatAddress(addr: MasterAddress): string[] {
  const lines = [
    addr.line1,
    addr.line2,
    [addr.city, addr.state, addr.stateCode ? `(${addr.stateCode})` : '']
      .filter(Boolean)
      .join(', '),
    addr.pinCode ? `PIN: ${addr.pinCode}` : '',
  ].filter((l) => l && l.trim() !== '');
  return lines;
}

export const CustomerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<CustomerDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await customerService.getById(id);
      setCustomer(res.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Customer not found.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleStatus = async () => {
    if (!customer || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await customerService.updateStatus(
        customer.id,
        customer.active ? 'archived' : 'active',
        customer.revision
      );
      setCustomer(res.customer);
      setShowStatusDialog(false);
    } catch (err) {
      setShowStatusDialog(false);
      setError(err instanceof Error ? err.message : 'Failed to update customer status.');
    } finally {
      setIsBusy(false);
    }
  };

  if (!id) return <ErrorState message="Invalid customer link." />;
  if (isLoading) return <LoadingState message="Loading customer details..." />;
  if (error && !customer) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} onRetry={() => void load()} />
        <Link to="/customers" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          Back to Customers
        </Link>
      </div>
    );
  }
  if (!customer) return null;

  const billingLines = formatAddress(customer.billingAddress);
  const shippingLines = formatAddress(customer.shippingAddress);

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={customer.name}
        subtitle={customer.contactPerson ? `Contact: ${customer.contactPerson}` : 'Customer record'}
        actions={
          <>
            <StatusBadge
              label={customer.active ? 'Active' : 'Archived'}
              tone={customer.active ? 'success' : 'neutral'}
            />
            {customer.active && (
              <Button variant="primary" onClick={() => navigate(`/customers/${customer.id}/edit`)}>
                Edit Customer
              </Button>
            )}
            <Button
              variant={customer.active ? 'danger' : 'outline'}
              onClick={() => setShowStatusDialog(true)}
            >
              {customer.active ? 'Archive' : 'Restore'}
            </Button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => void load()} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Contact Details
          </h2>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-[var(--bm-text-muted)]">Mobile</dt>
              <dd className="text-[var(--bm-text)]">{customer.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--bm-text-muted)]">WhatsApp</dt>
              <dd className="text-[var(--bm-text)]">{customer.whatsapp || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--bm-text-muted)]">Email</dt>
              <dd className="text-[var(--bm-text)] break-all">{customer.email || '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Tax &amp; Identity
          </h2>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-[var(--bm-text-muted)]">GSTIN</dt>
              <dd className="font-mono text-[var(--bm-text)]">{customer.gstin || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--bm-text-muted)]">PAN</dt>
              <dd className="font-mono text-[var(--bm-text)]">{customer.pan || '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Billing Address
          </h2>
          {billingLines.length > 0 ? (
            <address className="not-italic text-sm text-[var(--bm-text-secondary)] space-y-0.5">
              {billingLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </address>
          ) : (
            <p className="text-sm text-[var(--bm-text-muted)]">Not provided</p>
          )}
        </section>

        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Shipping Address
          </h2>
          {shippingLines.length > 0 ? (
            <address className="not-italic text-sm text-[var(--bm-text-secondary)] space-y-0.5">
              {shippingLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </address>
          ) : (
            <p className="text-sm text-[var(--bm-text-muted)]">Not provided</p>
          )}
        </section>
      </div>

      {customer.notes && (
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Notes
          </h2>
          <p className="text-sm text-[var(--bm-text-secondary)] whitespace-pre-wrap">
            {customer.notes}
          </p>
        </section>
      )}

      <div className="flex items-center justify-between text-xs text-[var(--bm-text-muted)] pt-2 border-t border-[var(--bm-border)]">
        <Link to="/customers" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          ← Back to Customers
        </Link>
        <span>
          Updated {customer.updatedAt ? new Date(customer.updatedAt).toLocaleString() : '—'}
        </span>
      </div>

      <ConfirmDialog
        open={showStatusDialog}
        title={customer.active ? 'Archive Customer?' : 'Restore Customer?'}
        description={
          customer.active
            ? `Archive "${customer.name}"? Archived customers cannot be edited until restored.`
            : `Restore "${customer.name}" to active customers?`
        }
        confirmLabel={customer.active ? 'Archive' : 'Restore'}
        variant={customer.active ? 'danger' : 'primary'}
        isBusy={isBusy}
        onCancel={() => setShowStatusDialog(false)}
        onConfirm={() => void handleToggleStatus()}
      />
    </div>
  );
};
