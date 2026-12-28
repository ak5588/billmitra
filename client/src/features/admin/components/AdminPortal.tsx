import React, { useState } from 'react';
import type { Theme, UserProfile } from '../../../types';
import { BusinessList } from './BusinessList';
import { CreateBusinessForm } from './CreateBusinessForm';
import { BusinessDetail } from './BusinessDetail';
import { ActivityLogList } from './ActivityLogList';

type AdminTab = 'businesses' | 'create' | 'detail' | 'activity';

interface AdminPortalProps {
  user: UserProfile;
  theme: Theme;
  onToggleTheme: () => void;
  onLogout: () => Promise<void>;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  user,
  theme,
  onToggleTheme,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminTab>('businesses');
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const handleLogout = async () => {
    setLogoutError(null);
    try {
      await onLogout();
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Logout failed.');
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-200">
      <header className="bg-white dark:bg-gray-800 shadow sticky top-0 z-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-bold text-primary">BillMitra Admin</h1>
            <span className="hidden sm:inline-flex px-2 py-0.5 text-xs font-semibold rounded-full bg-primary/10 text-primary">
              Super Admin
            </span>
          </div>

          <nav className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setTab('businesses')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'businesses' || tab === 'detail' || tab === 'create'
                  ? 'bg-primary text-white'
                  : 'bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              Businesses
            </button>
            <button
              type="button"
              onClick={() => setTab('activity')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'activity'
                  ? 'bg-primary text-white'
                  : 'bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              Activity
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600"
            >
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-3 py-1.5 rounded-md text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
            >
              Logout
            </button>
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <div className="text-xs text-gray-500 dark:text-gray-400">
          Signed in as <span className="font-semibold text-gray-700 dark:text-gray-200">{user.email}</span>
          {' '}• Client financial documents are intentionally inaccessible from the Super Admin portal.
        </div>

        {logoutError && (
          <div role="alert" className="p-3 rounded-md bg-red-50 dark:bg-red-900/30 text-sm text-red-700 dark:text-red-300">
            {logoutError}
          </div>
        )}

        {tab === 'businesses' && (
          <BusinessList
            onCreateNew={() => setTab('create')}
            onSelectBusiness={(id) => {
              setSelectedBusinessId(id);
              setTab('detail');
            }}
          />
        )}

        {tab === 'create' && (
          <CreateBusinessForm
            onCancel={() => setTab('businesses')}
            onCreated={(created) => {
              setSelectedBusinessId(created.id);
              setTab('detail');
            }}
          />
        )}

        {tab === 'detail' && selectedBusinessId && (
          <BusinessDetail
            businessId={selectedBusinessId}
            onBack={() => setTab('businesses')}
          />
        )}

        {tab === 'activity' && <ActivityLogList />}
      </main>
    </div>
  );
};
