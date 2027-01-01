import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { STORAGE_KEYS } from '../constants';
import { useAuthContext } from '../app/providers/AuthProvider';
import { useUnsavedChangesContext } from '../app/providers/UnsavedChangesProvider';
import {
  companyService,
  type BusinessContextDTO,
} from '../features/company/services/companyService';
import { ApiError } from '../services/api';
import {
  BoxIcon,
  BuildingIcon,
  ClipboardListIcon,
  ClockIcon,
  DocumentIcon,
  HomeIcon,
  SettingsIcon,
  TruckIcon,
  UsersIcon,
} from '../components/ui/Icons';
import { ErrorState, LoadingState } from '../components/ui/FeedbackStates';
import { AppSidebar, type NavItem } from './components/AppSidebar';
import { AppHeader } from './components/AppHeader';
import { MobileDrawer } from './components/MobileDrawer';
import { MobileBottomNav } from './components/MobileBottomNav';

export interface BusinessOutletContext {
  businessContext: BusinessContextDTO;
  refreshBusinessContext: () => Promise<void>;
}

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.SIDEBAR_COLLAPSED) === '1';
  } catch {
    return false;
  }
}

export const BusinessLayout: React.FC = () => {
  const { user, logout, clearSession } = useAuthContext();
  const { markSecurityBypass, confirmLogout } = useUnsavedChangesContext();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [businessContext, setBusinessContext] = useState<BusinessContextDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const loadContext = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const ctx = await companyService.getContext();
      setBusinessContext(ctx);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'BUSINESS_SUSPENDED' ||
          err.code === 'ACCOUNT_SUSPENDED' ||
          err.status === 401)
      ) {
        markSecurityBypass();
        clearSession(err.message);
        navigate('/login', { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load business workspace.');
    } finally {
      setIsLoading(false);
    }
  }, [clearSession, markSecurityBypass, navigate]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEYS.SIDEBAR_COLLAPSED, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleLogout = useCallback(async () => {
    setLogoutError(null);
    await confirmLogout(async () => {
      try {
        await logout();
        navigate('/login', { replace: true });
      } catch (err) {
        setLogoutError(err instanceof Error ? err.message : 'Logout failed. Please try again.');
      }
    });
  }, [confirmLogout, logout, navigate]);

  const navItems: NavItem[] = [
    { to: '/dashboard', label: 'Workspace', icon: <HomeIcon className="w-5 h-5 shrink-0" /> },
    { to: '/invoices', label: 'Invoices', icon: <DocumentIcon className="w-5 h-5 shrink-0" /> },
    { to: '/quotations', label: 'Quotations', icon: <ClipboardListIcon className="w-5 h-5 shrink-0" /> },
    { to: '/challans', label: 'Delivery Challans', icon: <TruckIcon className="w-5 h-5 shrink-0" /> },
    { to: '/documents/history', label: 'Document History', icon: <ClockIcon className="w-5 h-5 shrink-0" /> },
    { to: '/customers', label: 'Customers', icon: <UsersIcon className="w-5 h-5 shrink-0" /> },
    { to: '/items', label: 'Items & Services', icon: <BoxIcon className="w-5 h-5 shrink-0" /> },
    ...(businessContext?.showCompanyProfile
      ? [{ to: '/company', label: 'Company Profile', icon: <BuildingIcon className="w-5 h-5 shrink-0" /> }]
      : []),
    { to: '/settings', label: 'Settings', icon: <SettingsIcon className="w-5 h-5 shrink-0" /> },
  ];

  const bottomItems: NavItem[] = [
    { to: '/dashboard', label: 'Home', icon: <HomeIcon className="w-5 h-5" /> },
    { to: '/invoices', label: 'Invoices', icon: <DocumentIcon className="w-5 h-5" /> },
    { to: '/quotations', label: 'Quotes', icon: <ClipboardListIcon className="w-5 h-5" /> },
    { to: '/challans', label: 'Challans', icon: <TruckIcon className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen flex bg-[var(--bm-bg)] text-[var(--bm-text)]">
      <AppSidebar
        brandTitle={businessContext?.companyName || 'BillMitra'}
        brandSubtitle="Business Portal"
        items={navItems}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <AppHeader
          title={businessContext?.companyName || 'BillMitra Workspace'}
          userEmail={user?.email || ''}
          roleLabel="Business Owner"
          onOpenMobileMenu={() => setDrawerOpen(true)}
          menuButtonRef={menuBtnRef}
          onLogout={() => void handleLogout()}
        />

        {businessContext?.sandboxMode && (
          <div
            role="region"
            aria-label="Sandbox test mode indicator"
            className="bg-red-700 text-white px-4 py-1.5 text-center text-xs font-semibold tracking-wide"
          >
            SANDBOX — TEST MODE &bull; Synthetic database &amp; test numbers only &bull; Not for real business use
          </div>
        )}

        {logoutError && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] text-sm"
          >
            {logoutError}
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8">
          {isLoading ? (
            <LoadingState message="Loading business workspace..." />
          ) : error || !businessContext ? (
            <ErrorState message={error || 'Unable to load business context.'} onRetry={() => void loadContext()} />
          ) : (
            <Outlet context={{ businessContext, refreshBusinessContext: loadContext } satisfies BusinessOutletContext} />
          )}
        </main>
      </div>

      <MobileDrawer
        open={drawerOpen}
        brandTitle={businessContext?.companyName || 'BillMitra'}
        brandSubtitle="Business Portal"
        userEmail={user?.email || ''}
        items={navItems}
        onClose={() => setDrawerOpen(false)}
        restoreFocusRef={menuBtnRef}
      />

      <MobileBottomNav items={bottomItems} />
    </div>
  );
};
