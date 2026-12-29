import React from 'react';

type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-[var(--bm-success-soft)] text-[var(--bm-success-text)]',
  warning: 'bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)]',
  danger: 'bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)]',
  info: 'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]',
  neutral: 'bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)]',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone }) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize whitespace-nowrap ${TONE_CLASSES[tone]}`}
  >
    {label}
  </span>
);

export function toneForBusinessStatus(status: 'active' | 'suspended' | 'provisioning'): BadgeTone {
  if (status === 'active') return 'success';
  if (status === 'suspended') return 'danger';
  return 'warning';
}
