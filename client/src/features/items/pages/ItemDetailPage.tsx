import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { itemService } from '../services/itemService';
import type { ItemDTO } from '../types';
import {
  ITEM_TAX_CLASSIFICATION_LABELS,
  ITEM_TYPE_BADGE_TONE,
  ITEM_TYPE_LABELS,
} from '../../../constants/master';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';

export const ItemDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [item, setItem] = useState<ItemDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await itemService.getById(id);
      setItem(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Item not found.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleStatus = async () => {
    if (!item || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await itemService.updateStatus(
        item.id,
        item.active ? 'archived' : 'active',
        item.revision
      );
      setItem(res.item);
      setShowStatusDialog(false);
    } catch (err) {
      setShowStatusDialog(false);
      setError(err instanceof Error ? err.message : 'Failed to update item status.');
    } finally {
      setIsBusy(false);
    }
  };

  if (!id) return <ErrorState message="Invalid item link." />;
  if (isLoading) return <LoadingState message="Loading item details..." />;
  if (error && !item) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} onRetry={() => void load()} />
        <Link to="/items" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          Back to Items &amp; Services
        </Link>
      </div>
    );
  }
  if (!item) return null;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={item.name}
        subtitle={ITEM_TYPE_LABELS[item.type]}
        actions={
          <>
            <StatusBadge label={ITEM_TYPE_LABELS[item.type]} tone={ITEM_TYPE_BADGE_TONE[item.type]} />
            <StatusBadge
              label={item.active ? 'Active' : 'Archived'}
              tone={item.active ? 'success' : 'neutral'}
            />
            {item.active && (
              <Button variant="primary" onClick={() => navigate(`/items/${item.id}/edit`)}>
                Edit Item
              </Button>
            )}
            <Button
              variant={item.active ? 'danger' : 'outline'}
              onClick={() => setShowStatusDialog(true)}
            >
              {item.active ? 'Archive' : 'Restore'}
            </Button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => void load()} />}

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Type</dt>
            <dd className="mt-1 font-medium text-[var(--bm-text)]">{ITEM_TYPE_LABELS[item.type]}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Item Code</dt>
            <dd className="mt-1 font-mono text-[var(--bm-text)]">{item.code || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Unit</dt>
            <dd className="mt-1 text-[var(--bm-text)]">{item.unit || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Default Rate (INR)</dt>
            <dd className="mt-1 font-mono text-[var(--bm-text)]">
              {item.defaultRate !== null ? `₹${item.defaultRate}` : '— (Not set)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">HSN / SAC Code</dt>
            <dd className="mt-1 font-mono text-[var(--bm-text)]">{item.hsnSacCode || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Status</dt>
            <dd className="mt-1 text-[var(--bm-text)]">{item.active ? 'Active' : 'Archived'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Tax Classification (Default)</dt>
            <dd className="mt-1 text-[var(--bm-text)]">
              {item.taxClassification
                ? ITEM_TAX_CLASSIFICATION_LABELS[item.taxClassification]
                : '— (Not configured)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Default GST Rate</dt>
            <dd className="mt-1 font-mono text-[var(--bm-text)]">
              {item.defaultGstRate !== null ? `${item.defaultGstRate}%` : '— (Not set)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--bm-text-muted)]">Default Rate Basis</dt>
            <dd className="mt-1 text-[var(--bm-text)]">
              {item.priceIncludesGst === true
                ? 'GST Inclusive'
                : item.priceIncludesGst === false
                  ? 'GST Exclusive'
                  : '— (Not configured)'}
            </dd>
          </div>
        </dl>
      </section>

      {item.description && (
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-2">
          <h2 className="text-sm font-semibold text-[var(--bm-text)] uppercase tracking-wider">
            Description
          </h2>
          <p className="text-sm text-[var(--bm-text-secondary)] whitespace-pre-wrap">
            {item.description}
          </p>
        </section>
      )}

      <div className="flex items-center justify-between text-xs text-[var(--bm-text-muted)] pt-2 border-t border-[var(--bm-border)]">
        <Link to="/items" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          ← Back to Items &amp; Services
        </Link>
        <span>Updated {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '—'}</span>
      </div>

      <ConfirmDialog
        open={showStatusDialog}
        title={item.active ? 'Archive Item?' : 'Restore Item?'}
        description={
          item.active
            ? `Archive "${item.name}"? Archived items cannot be edited until restored, and their code remains reserved.`
            : `Restore "${item.name}" to the active catalog?`
        }
        confirmLabel={item.active ? 'Archive' : 'Restore'}
        variant={item.active ? 'danger' : 'primary'}
        isBusy={isBusy}
        onCancel={() => setShowStatusDialog(false)}
        onConfirm={() => void handleToggleStatus()}
      />
    </div>
  );
};
