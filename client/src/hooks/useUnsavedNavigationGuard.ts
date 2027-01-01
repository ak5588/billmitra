import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, type NavigateOptions } from 'react-router-dom';
import { useUnsavedChangesContext } from '../app/providers/UnsavedChangesProvider';

interface UseUnsavedNavigationGuardOptions {
  isDirty: boolean;
  isSaving: boolean;
  documentLabel: string;
  onSave: () => Promise<boolean>;
}

/**
 * Shared route-level unsaved-changes guard powered by React Router's `useBlocker`.
 * Protects desktop sidebar, mobile drawer, mobile bottom nav, internal links,
 * browser Back/Forward, switching document pages, Cancel, Escape, logout, and tab close.
 */
export function useUnsavedNavigationGuard({
  isDirty,
  isSaving,
  documentLabel,
  onSave,
}: UseUnsavedNavigationGuardOptions) {
  const navigate = useNavigate();
  const { registerGuard, consumeSecurityBypass } = useUnsavedChangesContext();

  const allowNextRef = useRef(false);
  const isDirtyRef = useRef(isDirty);
  const onSaveRef = useRef(onSave);
  const [isSavingToLeave, setIsSavingToLeave] = useState(false);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  // Register active editor for header logout interception.
  useEffect(() => {
    registerGuard({
      isDirty,
      isSaving: isSaving || isSavingToLeave,
      documentLabel,
      save: () => onSaveRef.current(),
    });
    return () => registerGuard(null);
  }, [documentLabel, isDirty, isSaving, isSavingToLeave, registerGuard]);

  // Protect browser refresh & tab close.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const shouldBlock = useCallback(() => {
    if (allowNextRef.current) {
      allowNextRef.current = false;
      return false;
    }
    if (consumeSecurityBypass()) {
      return false;
    }
    return isDirtyRef.current;
  }, [consumeSecurityBypass]);

  const blocker = useBlocker(shouldBlock);

  const navigateBypassingGuard = useCallback(
    (to: string, options?: NavigateOptions) => {
      allowNextRef.current = true;
      navigate(to, options);
    },
    [navigate]
  );

  const handleContinue = useCallback(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  const handleDiscard = useCallback(() => {
    if (blocker.state === 'blocked') {
      allowNextRef.current = true;
      blocker.proceed();
    }
  }, [blocker]);

  const handleSaveAndContinue = useCallback(async () => {
    if (blocker.state !== 'blocked') return;
    setIsSavingToLeave(true);
    try {
      const ok = await onSaveRef.current();
      if (!ok) {
        // Keep user inside the editor with their entered data & visible save error.
        blocker.reset();
        return;
      }
      // If newer edits arrived while saving, stay in the editor rather than losing them.
      if (isDirtyRef.current) {
        blocker.reset();
        return;
      }
      allowNextRef.current = true;
      blocker.proceed();
    } finally {
      setIsSavingToLeave(false);
    }
  }, [blocker]);

  const isBlocked = blocker.state === 'blocked';

  return {
    isBlocked,
    navigateBypassingGuard,
    dialogProps: {
      open: isBlocked,
      title: `Unsaved ${documentLabel} Changes`,
      description: `You have unsaved edits in this ${documentLabel.toLowerCase()}. Save before leaving, discard your changes, or continue editing.`,
      isSaving: isSavingToLeave,
      onContinue: handleContinue,
      onDiscard: handleDiscard,
      onSave: () => void handleSaveAndContinue(),
    },
  };
}
