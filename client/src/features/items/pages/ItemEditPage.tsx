import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { ItemForm } from '../components/ItemForm';
import { itemService } from '../services/itemService';
import type { ItemDTO, ItemInput } from '../types';

export const ItemEditPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [item, setItem] = useState<ItemDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await itemService.getById(id);
      setItem(res.item);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load item.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!id) return <ErrorState message="Invalid item link." />;
  if (isLoading) return <LoadingState message="Loading item..." />;
  if (error || !item) {
    return (
      <div className="space-y-4">
        <ErrorState message={error || 'Item not found.'} onRetry={() => void load()} />
        <Link to="/items" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          Back to Items &amp; Services
        </Link>
      </div>
    );
  }

  if (!item.active) {
    return (
      <div className="space-y-4 max-w-2xl">
        <PageHeader title={item.name} subtitle="Archived Item" />
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-warning)]/40 bg-[var(--bm-warning-soft)] p-5 text-sm text-[var(--bm-warning-text)] space-y-3"
        >
          <p>Archived items cannot be edited. Restore this item first to make changes.</p>
          <Link
            to={`/items/${item.id}`}
            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--bm-surface)] border border-[var(--bm-border-strong)] text-[var(--bm-text)] font-medium hover:bg-[var(--bm-surface-muted)]"
          >
            Back to Item Details
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (payload: ItemInput) => {
    const res = await itemService.update(item.id, payload);
    navigate(`/items/${res.item.id}`, { replace: true });
    return res.item;
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`Edit ${item.name}`} subtitle="Update catalog entry details." />
      <ItemForm
        key={`${item.id}-${item.revision}-${reloadNonce}`}
        mode="edit"
        initialItem={item}
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/items/${item.id}`)}
        onReloadLatest={() => void load()}
      />
    </div>
  );
};
