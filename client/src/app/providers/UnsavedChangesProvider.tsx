import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { UnsavedChangesDialog } from '../../components/ui/UnsavedChangesDialog';

export interface ActiveEditorGuard {
  isDirty: boolean;
  isSaving: boolean;
  documentLabel: string;
  save: () => Promise<boolean>;
}

interface UnsavedChangesContextValue {
  registerGuard: (guard: ActiveEditorGuard | null) => void;
  markSecurityBypass: () => void;
  consumeSecurityBypass: () => boolean;
  confirmLogout: (performLogout: () => Promise<void>) => Promise<void>;
}

const UnsavedChangesContext = createContext<UnsavedChangesContextValue | null>(null);

export const UnsavedChangesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const guardRef = useRef<ActiveEditorGuard | null>(null);
  const securityBypassRef = useRef(false);
  const [logoutAction, setLogoutAction] = useState<(() => Promise<void>) | null>(null);
  const [isSavingForLogout, setIsSavingForLogout] = useState(false);

  const registerGuard = useCallback((guard: ActiveEditorGuard | null) => {
    guardRef.current = guard;
  }, []);

  const markSecurityBypass = useCallback(() => {
    securityBypassRef.current = true;
  }, []);

  const consumeSecurityBypass = useCallback(() => {
    if (securityBypassRef.current) {
      securityBypassRef.current = false;
      return true;
    }
    return false;
  }, []);

  const confirmLogout = useCallback(async (performLogout: () => Promise<void>) => {
    const active = guardRef.current;
    if (!active || !active.isDirty) {
      securityBypassRef.current = true;
      await performLogout();
      return;
    }
    setLogoutAction(() => performLogout);
  }, []);

  const handleLogoutSave = useCallback(async () => {
    const active = guardRef.current;
    const action = logoutAction;
    if (!active || !action) return;
    setIsSavingForLogout(true);
    try {
      const ok = await active.save();
      if (!ok) {
        setLogoutAction(null);
        return;
      }
      if (guardRef.current?.isDirty) {
        // Newer unsaved edits exist after save completed; keep user in editor!
        setLogoutAction(null);
        return;
      }
      securityBypassRef.current = true;
      setLogoutAction(null);
      await action();
    } finally {
      setIsSavingForLogout(false);
    }
  }, [logoutAction]);

  const handleLogoutDiscard = useCallback(async () => {
    const action = logoutAction;
    if (!action) return;
    securityBypassRef.current = true;
    setLogoutAction(null);
    await action();
  }, [logoutAction]);

  return (
    <UnsavedChangesContext.Provider
      value={{ registerGuard, markSecurityBypass, consumeSecurityBypass, confirmLogout }}
    >
      {children}
      <UnsavedChangesDialog
        open={logoutAction !== null}
        title="Unsaved Changes Before Logout"
        description={`You have unsaved edits in this ${guardRef.current?.documentLabel || 'document'}. Save before logging out or discard your changes.`}
        discardLabel="Discard & Logout"
        saveLabel="Save & Logout"
        isSaving={isSavingForLogout}
        onContinue={() => setLogoutAction(null)}
        onDiscard={() => void handleLogoutDiscard()}
        onSave={() => void handleLogoutSave()}
      />
    </UnsavedChangesContext.Provider>
  );
};

export function useUnsavedChangesContext(): UnsavedChangesContextValue {
  const ctx = useContext(UnsavedChangesContext);
  if (!ctx) {
    throw new Error('useUnsavedChangesContext must be used inside UnsavedChangesProvider.');
  }
  return ctx;
}
