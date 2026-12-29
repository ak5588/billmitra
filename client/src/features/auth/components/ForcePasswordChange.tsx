import React, { useState } from 'react';
import { MIN_PASSWORD_LENGTH } from '../../../constants';
import { Button } from '../../../components/ui/Button';

interface ForcePasswordChangeProps {
  userEmail: string;
  mandatory?: boolean;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<unknown>;
  onLogout: () => Promise<void>;
  onCancel?: () => void;
}

const inputCls =
  'mt-1 w-full px-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-[var(--bm-text)] text-sm';

export const ForcePasswordChange: React.FC<ForcePasswordChangeProps> = ({
  userEmail,
  mandatory = true,
  onChangePassword,
  onLogout,
  onCancel,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    if (!currentPassword || !newPassword) {
      setError('Current and new passwords are required.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onChangePassword(currentPassword, newPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md w-full bg-[var(--bm-surface)] border border-[var(--bm-border)] shadow-xl rounded-2xl p-8 space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-[var(--bm-text)]">
          {mandatory ? 'Password Change Required' : 'Change Password'}
        </h1>
        <p className="mt-2 text-sm text-[var(--bm-text-secondary)]">
          Update the password for <span className="font-semibold">{userEmail}</span>.
          {mandatory
            ? ' You must complete this before accessing your workspace.'
            : ' All active sessions will be signed out after updating.'}
        </p>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="current-password" className="block text-sm font-medium text-[var(--bm-text)]">
            Current Password
          </label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={inputCls}
          />
        </div>

        <div>
          <label htmlFor="new-password" className="block text-sm font-medium text-[var(--bm-text)]">
            New Password (min {MIN_PASSWORD_LENGTH} characters)
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputCls}
          />
        </div>

        <div>
          <label htmlFor="confirm-new-password" className="block text-sm font-medium text-[var(--bm-text)]">
            Confirm New Password
          </label>
          <input
            id="confirm-new-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={inputCls}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-[var(--bm-danger-soft)] border border-[var(--bm-danger)]/30 px-3 py-2 text-sm text-[var(--bm-danger-text)]"
          >
            {error}
          </div>
        )}

        <Button type="submit" isLoading={isSubmitting} className="w-full" size="lg">
          {isSubmitting ? 'Updating...' : 'Update Password'}
        </Button>
      </form>

      <div className="flex items-center justify-center gap-4 border-t border-[var(--bm-border)] pt-4">
        {!mandatory && onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Back
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => void onLogout()} className="text-[var(--bm-danger)]">
          Sign out
        </Button>
      </div>
    </div>
  );
};
