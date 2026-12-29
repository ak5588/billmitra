import { useEffect, useRef } from 'react';

interface MasterFormShortcutsOptions {
  enabled?: boolean;
  onSave: () => void;
  onCancel: () => void;
}

/**
 * Registers F2 (save) and Escape (safe cancel) scoped to an active master form page.
 * Ignores key repeats, IME composition, and events while a modal dialog is open.
 */
export function useMasterFormShortcuts({
  enabled = true,
  onSave,
  onCancel,
}: MasterFormShortcutsOptions): void {
  const onSaveRef = useRef(onSave);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      // Defer to any open modal dialog (ConfirmDialog, mobile drawer, etc.).
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        return;
      }

      if (event.key === 'F2') {
        event.preventDefault();
        onSaveRef.current();
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled]);
}
