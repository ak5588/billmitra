import React from 'react';
import { Button } from './Button';

export const LoadingState: React.FC<{ message?: string }> = ({ message = 'Loading...' }) => (
  <div
    role="status"
    className="flex flex-col items-center justify-center gap-3 py-12 px-4 text-center text-sm text-[var(--bm-text-muted)]"
  >
    <div
      aria-hidden="true"
      className="h-7 w-7 animate-spin rounded-full border-3 border-[var(--bm-primary)] border-t-transparent"
    />
    <p>{message}</p>
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="py-12 px-4 text-center space-y-2">
    <p className="text-base font-semibold text-[var(--bm-text)]">{title}</p>
    {description && <p className="text-sm text-[var(--bm-text-muted)] max-w-md mx-auto">{description}</p>}
    {action && <div className="pt-2">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="rounded-lg border border-[var(--bm-danger)]/30 bg-[var(--bm-danger-soft)] px-4 py-3 text-sm text-[var(--bm-danger-text)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
  >
    <span>{message}</span>
    {onRetry && (
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    )}
  </div>
);

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-2xl font-bold tracking-tight text-[var(--bm-text)] truncate">{title}</h1>
      {subtitle && <p className="mt-0.5 text-sm text-[var(--bm-text-muted)]">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
  </div>
);
