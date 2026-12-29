import React, { useState } from 'react';
import { API_URL } from '../../../services/api';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<unknown>;
  initialNotice?: string | null;
  onRetryConnection?: () => void;
}

export const Login: React.FC<LoginProps> = ({ onLogin, initialNotice, onRetryConnection }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showResetHelp, setShowResetHelp] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError('Email and password are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onLogin(trimmedEmail, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md w-full bg-[var(--bm-surface)] border border-[var(--bm-border)] shadow-xl rounded-2xl p-8 sm:p-10 space-y-6">
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[var(--bm-nav-bg)] text-white font-bold text-xl mb-1">
          BM
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--bm-text)]">BillMitra</h1>
        <p className="text-sm text-[var(--bm-text-muted)]">
          Sign in with your administrator-provided account.
        </p>
      </div>

      {initialNotice && !error && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-warning-soft)] border border-[var(--bm-warning)]/30 px-3 py-2.5 text-sm text-[var(--bm-warning-text)] space-y-2"
        >
          <p>{initialNotice}</p>
          {onRetryConnection && (
            <button
              type="button"
              onClick={onRetryConnection}
              className="font-semibold underline text-xs cursor-pointer"
            >
              Retry connection
            </button>
          )}
        </div>
      )}

      <form className="space-y-5" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-[var(--bm-text)]">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full px-3 py-2.5 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-[var(--bm-text)] text-sm min-h-[42px]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-medium text-[var(--bm-text)]">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowResetHelp(true)}
              className="text-xs font-medium text-[var(--bm-primary)] hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
          <div className="mt-1 relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="•••••••••••••••"
              className="w-full px-3 py-2.5 pr-14 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-[var(--bm-text)] text-sm min-h-[42px]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-text)] cursor-pointer"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-[var(--bm-danger-soft)] border border-[var(--bm-danger)]/30 px-3 py-2.5 text-sm text-[var(--bm-danger-text)]"
          >
            {error}
          </div>
        )}

        <Button type="submit" isLoading={isSubmitting} size="lg" className="w-full">
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <div className="text-center text-xs text-[var(--bm-text-muted)] space-y-1.5 border-t border-[var(--bm-border)] pt-4">
        <p>
          Public registration is disabled. Accounts are created and managed by the BillMitra
          administrator.
        </p>
        <p className="opacity-75">API: {API_URL}</p>
      </div>

      <ConfirmDialog
        open={showResetHelp}
        title="Account Access & Password Reset"
        description="Self-service email password reset is not enabled. Contact your BillMitra administrator to reset your password."
        confirmLabel="Close"
        cancelLabel="Dismiss"
        onConfirm={() => setShowResetHelp(false)}
        onCancel={() => setShowResetHelp(false)}
      >
        <div className="space-y-2 text-xs text-[var(--bm-text-secondary)]">
          <p>
            Local operators can reset an account interactively from the{' '}
            <code className="px-1 py-0.5 rounded bg-[var(--bm-surface-muted)]">server</code> folder
            (minimum 15 characters; invalidates existing sessions):
          </p>
          <pre className="bg-[var(--bm-surface-muted)] border border-[var(--bm-border)] text-[var(--bm-text)] p-3 rounded-lg overflow-x-auto">
{`cd server
npm run list-users
npm run reset-password`}
          </pre>
        </div>
      </ConfirmDialog>
    </div>
  );
};
