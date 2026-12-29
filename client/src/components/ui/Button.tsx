import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--bm-primary)] hover:bg-[var(--bm-primary-hover)] text-white border border-transparent',
  secondary:
    'bg-[var(--bm-surface-muted)] hover:opacity-90 text-[var(--bm-text)] border border-[var(--bm-border)]',
  danger:
    'bg-[var(--bm-danger)] hover:bg-[var(--bm-danger-hover)] text-white border border-transparent',
  outline:
    'bg-transparent hover:bg-[var(--bm-surface-muted)] text-[var(--bm-text)] border border-[var(--bm-border-strong)]',
  ghost:
    'bg-transparent hover:bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs min-h-[34px]',
  md: 'px-4 py-2 text-sm min-h-[40px]',
  lg: 'px-5 py-2.5 text-sm min-h-[44px]',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled || isLoading}
    className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    {...rest}
  >
    {isLoading && (
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    )}
    {children}
  </button>
);
