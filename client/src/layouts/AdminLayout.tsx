import React, { useState, useRef, useCallback } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { STORAGE_KEYS } from '../constants';
import { useAuthContext } from '../app/providers/AuthProvider';
import { BuildingIcon, ClockIcon, DocumentIcon, KeyIcon, PlusIcon } from '../components/ui/Icons';
import { AppSidebar, type NavItem } from './components/AppSidebar';
import { AppHeader } from './components/AppHeader';
import { MobileDrawer } from './components/MobileDrawer';
import { MobileBottomNav } from './components/MobileBottomNav';

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.SIDEBAR_COLLAPSED) === '1';
  } catch {
    return false;
  }
}

export const AdminLayout: React.FC = () => {
  const { user, logout } = useAuthContext();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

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
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Logout failed. Please try again.');
    }
  }, [logout, navigate]);

  const sidebarItems: NavItem[] = [
    { to: '/admin/businesses', label: 'Businesses', icon: <BuildingIcon className="w-5 h-5 shrink-0" /> },
    { to: '/admin/templates', label: 'Templates', icon: <DocumentIcon className="w-5 h-5 shrink-0" /> },
    { to: '/admin/activity', label: 'Activity History', icon: <ClockIcon className="w-5 h-5 shrink-0" /> },
    { to: '/account/change-password', label: 'Change Password', icon: <KeyIcon className="w-5 h-5 shrink-0" /> },
  ];

  const bottomItems: NavItem[] = [
    { to: '/admin/businesses', label: 'Businesses', icon: <BuildingIcon className="w-5 h-5" />, end: true },
    { to: '/admin/templates', label: 'Templates', icon: <DocumentIcon className="w-5 h-5" /> },
    { to: '/admin/businesses/new', label: 'New', icon: <PlusIcon className="w-5 h-5" /> },
    { to: '/admin/activity', label: 'Activity', icon: <ClockIcon className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen flex bg-[var(--bm-bg)] text-[var(--bm-text)]">
      <AppSidebar
        brandTitle="BillMitra"
        brandSubtitle="Super Admin"
        items={sidebarItems}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
        footer={
          !collapsed ? (
            <p className="text-[11px] leading-relaxed text-[var(--bm-nav-muted)]">
              Client financial records are isolated from administration.
            </p>
          ) : null
        }
      />

      <div className="flex-1 flex flex-col min-w-0">
        <AppHeader
          title="BillMitra Administration"
          userEmail={user?.email || ''}
          roleLabel="Super Admin"
          onOpenMobileMenu={() => setDrawerOpen(true)}
          menuButtonRef={menuBtnRef}
          onLogout={() => void handleLogout()}
        />

        {logoutError && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] text-sm"
          >
            {logoutError}
          </div>
        )}

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8">
          <Outlet />
        </main>
      </div>

      <MobileDrawer
        open={drawerOpen}
        brandTitle="BillMitra"
        brandSubtitle="Super Admin"
        userEmail={user?.email || ''}
        items={sidebarItems}
        onClose={() => setDrawerOpen(false)}
        restoreFocusRef={menuBtnRef}
      />

      <MobileBottomNav items={bottomItems} />
    </div>
  );
};
