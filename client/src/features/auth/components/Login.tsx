import React, { useState } from 'react';
import { API_URL } from '../../../services/api';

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
    <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 px-4 py-8">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 shadow-2xl rounded-2xl p-8 sm:p-10 space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-primary">Welcome to BillMitra</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            Sign in with your administrator-provided account.
          </p>
        </div>

        {initialNotice && !error && (
          <div
            role="status"
            className="rounded-md bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm text-amber-800 dark:text-amber-200 space-y-2"
          >
            <p>{initialNotice}</p>
            {onRetryConnection && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="font-medium text-primary hover:underline text-xs"
              >
                Retry connection
              </button>
            )}
          </div>
        )}

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300"
            >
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
              className="mt-1 w-full px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowResetHelp(true)}
                className="text-xs font-medium text-primary hover:underline focus:outline-none focus:underline"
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
                className="w-full px-3 py-2 pr-14 bg-white dark:bg-gray-700 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-gray-500 hover:text-gray-700 dark:text-gray-300 focus:outline-none focus:underline"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-3 py-2 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-primary hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-dark transition duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            )}
            <span>{isSubmitting ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        <div className="text-center text-sm text-gray-500 dark:text-gray-400 space-y-2 border-t dark:border-gray-700 pt-4">
          <p>
            Public registration is disabled. Accounts are created and managed by the BillMitra
            administrator.
          </p>
          <p className="text-xs text-gray-400 dark:text-gray-500">API: {API_URL}</p>
        </div>
      </div>

      {showResetHelp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-help-title"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowResetHelp(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowResetHelp(false);
          }}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="reset-help-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              Account Access & Password Reset
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Self-service email password reset is not enabled. Contact your BillMitra administrator
              to reset your password.
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Local operators can reset an account interactively from the{' '}
              <code className="px-1 py-0.5 rounded bg-gray-100 dark:bg-gray-700">server</code>{' '}
              folder (minimum 15 characters; invalidates existing sessions):
            </p>
            <pre className="text-xs bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-200 p-3 rounded-lg overflow-x-auto">
{`cd server
npm run list-users
npm run reset-password`}
            </pre>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowResetHelp(false)}
                className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-dark rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
