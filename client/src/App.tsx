import React, { useEffect, useCallback } from 'react';
import { STORAGE_KEYS } from './constants';
import { useAuth } from './features/auth/hooks/useAuth';
import { Login } from './features/auth/components/Login';
import { ForcePasswordChange } from './features/auth/components/ForcePasswordChange';
import { AdminPortal } from './features/admin/components/AdminPortal';
import { OwnerPortal } from './features/company/components/OwnerPortal';
import { useLocalStorage } from './hooks/useLocalStorage';
import type { Theme } from './types';

const App: React.FC = () => {
  const {
    user,
    currentUser,
    isCheckingSession,
    sessionError,
    refreshSession,
    login,
    logout,
    changePassword,
    clearSession,
  } = useAuth();

  const themeKey = currentUser ? `${currentUser}_${STORAGE_KEYS.THEME}` : STORAGE_KEYS.THEME;
  const [theme, setTheme] = useLocalStorage<Theme>(themeKey, 'light');

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, [setTheme]);

  if (isCheckingSession && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <div className="text-center space-y-3">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-gray-600 dark:text-gray-400">Checking session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Login
        onLogin={login}
        initialNotice={sessionError}
        onRetryConnection={() => void refreshSession()}
      />
    );
  }

  if (user.mustChangePassword) {
    return (
      <ForcePasswordChange
        userEmail={user.email}
        onChangePassword={changePassword}
        onLogout={logout}
      />
    );
  }

  if (user.role === 'super_admin') {
    return (
      <AdminPortal
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={logout}
      />
    );
  }

  if (!user.businessId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 px-4 py-8">
        <div className="max-w-lg w-full bg-white dark:bg-gray-800 shadow-xl rounded-2xl p-8 space-y-6">
          <div className="border-b dark:border-gray-700 pb-4">
            <h1 className="text-2xl font-bold text-primary">Business Setup Pending</h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Signed in as{' '}
              <span className="font-semibold text-gray-900 dark:text-white">{user.email}</span>
            </p>
          </div>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            Your account is not linked to an active business yet. Business data access is
            restricted until your administrator completes business provisioning.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void logout()}
              className="px-4 py-2 text-sm font-medium rounded-md text-white bg-primary hover:bg-primary-dark"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <OwnerPortal
      user={user}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onLogout={logout}
      onAccountBlocked={(msg) => clearSession(msg)}
    />
  );
};

export default App;
