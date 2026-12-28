import React from 'react';
import { Link } from 'react-router-dom';
import { useAuthContext } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../app/providers/ThemeProvider';
import { PageHeader } from '../../../components/ui/FeedbackStates';
import { Button } from '../../../components/ui/Button';
import type { ThemeMode } from '../../../types';

const THEME_OPTIONS: { value: ThemeMode; label: string; description: string }[] = [
  { value: 'light', label: 'Light', description: 'Crisp light workspace surface.' },
  { value: 'dark', label: 'Dark', description: 'Low-glare navy/slate dark theme.' },
  { value: 'system', label: 'System', description: 'Follows your device preference.' },
];

export const SettingsPage: React.FC = () => {
  const { user, logout } = useAuthContext();
  const { themeMode, setThemeMode } = useTheme();

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="Account & Preferences" subtitle="Manage your theme and account security." />

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--bm-text)]">Account Identity</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-[var(--bm-text-muted)]">Name</dt>
            <dd className="font-medium text-[var(--bm-text)]">{user?.name || '—'}</dd>
          </div>
          <div>
            <dt className="text-[var(--bm-text-muted)]">Email</dt>
            <dd className="font-medium text-[var(--bm-text)] break-all">{user?.email}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            to="/account/change-password"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Change Password
          </Link>
          <Button variant="danger" onClick={() => void logout()}>
            Sign Out
          </Button>
        </div>
      </section>

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--bm-text)]">Appearance</h2>
        <p className="text-sm text-[var(--bm-text-secondary)]">
          Application theme affects the workspace interface only, not future printable documents.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Theme mode">
          {THEME_OPTIONS.map((opt) => {
            const active = themeMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setThemeMode(opt.value)}
                className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--bm-primary)] bg-[var(--bm-primary-soft)]'
                    : 'border-[var(--bm-border)] hover:bg-[var(--bm-surface-muted)]'
                }`}
              >
                <p className="text-sm font-semibold text-[var(--bm-text)]">{opt.label}</p>
                <p className="text-xs text-[var(--bm-text-muted)] mt-0.5">{opt.description}</p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
