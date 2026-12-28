import React, { useState, useEffect, useCallback } from 'react';
import type { Theme, UserProfile } from '../../../types';
import { getAssetUrl } from '../../admin/services/adminService';
import {
  companyService,
  type BusinessContextDTO,
  type OwnerCompanyProfileDTO,
} from '../services/companyService';
import { ApiError } from '../../../services/api';

type OwnerTab = 'workspace' | 'profile';

interface OwnerPortalProps {
  user: UserProfile;
  theme: Theme;
  onToggleTheme: () => void;
  onLogout: () => Promise<void>;
  onAccountBlocked: (message: string) => void;
}

export const OwnerPortal: React.FC<OwnerPortalProps> = ({
  user,
  theme,
  onToggleTheme,
  onLogout,
  onAccountBlocked,
}) => {
  const [tab, setTab] = useState<OwnerTab>('workspace');
  const [context, setContext] = useState<BusinessContextDTO | null>(null);
  const [profile, setProfile] = useState<OwnerCompanyProfileDTO | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    setIsLoadingContext(true);
    setError(null);
    try {
      const ctx = await companyService.getContext();
      setContext(ctx);
      if (!ctx.showCompanyProfile) {
        setProfile(null);
        setTab('workspace');
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'BUSINESS_SUSPENDED' || err.code === 'ACCOUNT_SUSPENDED')
      ) {
        onAccountBlocked(err.message);
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load business context.');
    } finally {
      setIsLoadingContext(false);
    }
  }, [onAccountBlocked]);

  const loadProfile = useCallback(async () => {
    setIsLoadingProfile(true);
    setProfileError(null);
    try {
      const data = await companyService.getProfile();
      setProfile(data);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PROFILE_HIDDEN') {
        setProfile(null);
        setContext((c) => (c ? { ...c, showCompanyProfile: false } : c));
        setTab('workspace');
        setProfileError('Company profile visibility has been disabled by your administrator.');
        return;
      }
      setProfileError(err instanceof Error ? err.message : 'Failed to load company profile.');
    } finally {
      setIsLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (tab === 'profile' && context?.showCompanyProfile) {
      void loadProfile();
    }
  }, [tab, context?.showCompanyProfile, loadProfile]);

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
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-primary">
              {context?.companyName || 'BillMitra'}
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
          </div>

          <nav className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setTab('workspace')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'workspace'
                  ? 'bg-primary text-white'
                  : 'bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              Workspace
            </button>
            {context?.showCompanyProfile && (
              <button
                type="button"
                onClick={() => setTab('profile')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                  tab === 'profile'
                    ? 'bg-primary text-white'
                    : 'bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600'
                }`}
              >
                Company Profile
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-gray-200 dark:bg-gray-700"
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

      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {error && (
          <div role="alert" className="p-4 rounded-lg bg-red-50 dark:bg-red-900/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {logoutError && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-900/30 text-sm text-red-700 dark:text-red-300">
            {logoutError}
          </div>
        )}
        {profileError && (
          <div role="alert" className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-sm text-amber-800 dark:text-amber-200">
            {profileError}
          </div>
        )}

        {isLoadingContext ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-8 text-center text-sm text-gray-500">
            Loading workspace...
          </div>
        ) : tab === 'workspace' && context ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
              Welcome, {context.account.name || context.account.email}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Your business account for <span className="font-semibold">{context.companyName}</span>{' '}
              is active and securely isolated.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-sm">
              <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                <div className="text-xs text-gray-500 dark:text-gray-400">Account Status</div>
                <div className="font-semibold capitalize text-green-600 dark:text-green-400 mt-1">
                  {context.status}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                <div className="text-xs text-gray-500 dark:text-gray-400">Configured Tax Mode</div>
                <div className="font-semibold uppercase mt-1">
                  {context.defaultTaxMode.replace('_', '-')}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                <div className="text-xs text-gray-500 dark:text-gray-400">Owner Email</div>
                <div className="font-semibold truncate mt-1">{context.account.email}</div>
              </div>
            </div>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4 text-sm text-blue-900 dark:text-blue-200">
              Billing, customer/item masters, quotations, delivery challans, and document history
              will be introduced in upcoming implementation phases.
            </div>
          </div>
        ) : null}

        {tab === 'profile' && context?.showCompanyProfile && (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-6">
            <div className="border-b dark:border-gray-700 pb-3">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Company Profile (Read-Only)
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Company details and branding are managed by your BillMitra administrator.
              </p>
            </div>

            {isLoadingProfile || !profile ? (
              <p className="text-sm text-gray-500">
                {isLoadingProfile ? 'Loading company profile...' : 'Profile unavailable.'}
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">Company Name</dt>
                    <dd className="font-semibold">{profile.company.name || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">Trade Name</dt>
                    <dd>{profile.company.tradeName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">Mobile / WhatsApp</dt>
                    <dd>
                      {profile.company.mobile || '—'}
                      {profile.company.whatsapp ? ` / ${profile.company.whatsapp}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">Company Email</dt>
                    <dd>{profile.company.email || '—'}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-gray-500 dark:text-gray-400">Address</dt>
                    <dd>
                      {[
                        profile.company.address.line1,
                        profile.company.address.line2,
                        profile.company.address.city,
                        profile.company.address.state,
                        profile.company.address.pinCode,
                        profile.company.address.country,
                      ]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">GSTIN</dt>
                    <dd className="font-mono">{profile.company.tax.gstin || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">PAN</dt>
                    <dd className="font-mono">{profile.company.tax.pan || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">Bank</dt>
                    <dd>{profile.company.banking.bankName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500 dark:text-gray-400">IFSC / UPI</dt>
                    <dd className="font-mono">
                      {profile.company.banking.ifsc || '—'}
                      {profile.company.banking.upiId ? ` • ${profile.company.banking.upiId}` : ''}
                    </dd>
                  </div>
                </dl>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t dark:border-gray-700">
                  {(
                    [
                      ['Logo', profile.branding.logoAssetId],
                      ['Signature', profile.branding.signatureAssetId],
                      ['Stamp', profile.branding.stampAssetId],
                      ['Payment QR', profile.branding.paymentQrAssetId],
                    ] as const
                  ).map(([label, assetId]) => (
                    <div key={label} className="space-y-1">
                      <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
                      <div className="h-20 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center p-1 overflow-hidden">
                        {assetId ? (
                          <img
                            src={getAssetUrl(assetId)}
                            alt={label}
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-xs text-gray-400">None</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
