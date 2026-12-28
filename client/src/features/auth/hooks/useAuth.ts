import { useState, useEffect, useCallback, useRef } from 'react';
import { STORAGE_KEYS } from '../../../constants';
import { authService } from '../services/authService';
import { ApiError } from '../../../services/api';
import type { UserProfile } from '../../../types';

const ACCOUNT_BLOCKED_CODES = new Set(['ACCOUNT_SUSPENDED', 'ACCOUNT_UNPROVISIONED']);

function cleanupLegacyAuthStorage() {
  // Remove obsolete V1 localStorage/sessionStorage auth tokens without touching user preferences.
  localStorage.removeItem(STORAGE_KEYS.LEGACY_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.LEGACY_USER);
  sessionStorage.removeItem(STORAGE_KEYS.LEGACY_USER);
}

export function useAuth() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const hasCheckedRef = useRef(false);

  const clearSession = useCallback((message?: string | null) => {
    cleanupLegacyAuthStorage();
    setUser(null);
    setSessionError(message ?? null);
  }, []);

  const refreshSession = useCallback(async () => {
    cleanupLegacyAuthStorage();
    setIsCheckingSession(true);
    setSessionError(null);
    try {
      const { user: activeUser } = await authService.getMe();
      setUser(activeUser);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          // Confirmed missing, expired, or revoked session.
          setUser(null);
          return;
        }
        if (err.status === 403 && ACCOUNT_BLOCKED_CODES.has(err.code)) {
          setUser(null);
          setSessionError(err.message);
          return;
        }
        // Network timeout, server outage, or 503: keep existing state and surface connection error.
        setSessionError(err.message);
        return;
      }
      setSessionError('Unable to verify your session right now. Please retry.');
    } finally {
      setIsCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    if (hasCheckedRef.current) return;
    hasCheckedRef.current = true;
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string) => {
    setSessionError(null);
    const { user: activeUser } = await authService.login(email, password);
    cleanupLegacyAuthStorage();
    setUser(activeUser);
    return activeUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch (err) {
      // Only ignore confirmed 401 (already logged out); otherwise surface failure cleanly.
      if (!(err instanceof ApiError && err.status === 401)) {
        throw err;
      }
    } finally {
      cleanupLegacyAuthStorage();
      setUser(null);
      setSessionError(null);
    }
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await authService.changePassword(currentPassword, newPassword);
    cleanupLegacyAuthStorage();
    setUser(null);
    setSessionError(res.message || 'Password updated. Please sign in again.');
    return res;
  }, []);

  return {
    user,
    currentUser: user?.email ?? null,
    isCheckingSession,
    sessionError,
    refreshSession,
    login,
    logout,
    changePassword,
    clearSession,
  };
}
