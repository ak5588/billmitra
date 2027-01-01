import React, { useEffect } from 'react';
import { Button } from './Button';

interface UnsavedChangesDialogProps {
  open: boolean;
  title?: string;
  description?: string;
  discardLabel?: string;
  saveLabel?: string;
  isSaving?: boolean;
  onContinue: () => void;
  onDiscard: () => void;
  onSave?: () => void;
}

export const UnsavedChangesDialog: React.FC<UnsavedChangesDialogProps> = ({
  open,
  title = 'Unsaved Changes',
  description = 'You have unsaved edits. Save your changes before leaving, discard them, or continue editing.',
  discardLabel = 'Discard Changes',
  saveLabel = 'Save & Continue',
  isSaving = false,
  onContinue,
  onDiscard,
  onSave,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        e.preventDefault();
        e.stopPropagation();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isSaving, onContinue, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bm-unsaved-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--bm-surface-elevated)] border border-[var(--bm-border)] shadow-xl p-6 space-y-4">
        <div className="space-y-1.5">
          <h2 id="bm-unsaved-title" className="text-lg font-semibold text-[var(--bm-text)]">
            {title}
          </h2>
          <p className="text-sm text-[var(--bm-text-secondary)]">{description}</p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" disabled={isSaving} onClick={onContinue}>
            Continue Editing
          </Button>
          <Button variant="danger" size="sm" disabled={isSaving} onClick={onDiscard}>
            {discardLabel}
          </Button>
          {onSave && (
            <Button size="sm" isLoading={isSaving} onClick={onSave}>
              {saveLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
