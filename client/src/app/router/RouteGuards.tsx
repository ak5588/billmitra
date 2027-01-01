import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthContext } from '../providers/AuthProvider';
import { LoadingState } from '../../components/ui/FeedbackStates';
import { Button } from '../../components/ui/Button';
import type { UserRole } from '../../types';

export function getDefaultRouteForRole(role: UserRole): string {
  return role === 'super_admin' ? '/admin/businesses' : '/dashboard';
}

export function getSafeInternalRedirect(candidate: unknown, role: UserRole): string {
  const fallback = getDefaultRouteForRole(role);
  if (typeof candidate !== 'string') return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('\\')) {
    return fallback;
  }

  if (role === 'super_admin') {
    if (candidate.startsWith('/admin') || candidate === '/account/change-password') {
      return candidate;
    }
    return fallback;
  }

  if (
    candidate === '/dashboard' ||
    candidate === '/company' ||
    candidate === '/settings' ||
    candidate === '/account/change-password' ||
    candidate === '/invoices' ||
    candidate.startsWith('/invoices/') ||
    candidate.startsWith('/invoices?') ||
    candidate === '/quotations' ||
    candidate.startsWith('/quotations/') ||
    candidate.startsWith('/quotations?') ||
    candidate === '/challans' ||
    candidate.startsWith('/challans/') ||
    candidate.startsWith('/challans?') ||
    candidate === '/documents/history' ||
    candidate.startsWith('/documents/history/') ||
    candidate.startsWith('/documents/history?') ||
    candidate === '/customers' ||
    candidate.startsWith('/customers/') ||
    candidate.startsWith('/customers?') ||
    candidate === '/items' ||
    candidate.startsWith('/items/') ||
    candidate.startsWith('/items?')
  ) {
    return candidate;
  }

  return fallback;
}

export const RequireAuth: React.FC<{ allowPasswordChangePage?: boolean }> = ({
  allowPasswordChangePage = false,
}) => {
  const { user, isCheckingSession } = useAuthContext();
  const location = useLocation();

  if (isCheckingSession && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)]">
        <LoadingState message="Checking session..." />
      </div>
    );
  }

  if (!user) {
    const requestedPath = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from: requestedPath }} replace />;
  }

  if (user.mustChangePassword && !allowPasswordChangePage) {
    return <Navigate to="/account/change-password" replace />;
  }

  return <Outlet />;
};

export const RequireRole: React.FC<{ role: UserRole }> = ({ role }) => {
  const { user, logout } = useAuthContext();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== role) {
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
  }

  if (role === 'business_owner' && !user.businessId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] px-4">
        <div className="max-w-lg w-full bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-2xl shadow-lg p-8 space-y-4">
          <h1 className="text-2xl font-bold text-[var(--bm-text)]">Business Setup Pending</h1>
          <p className="text-sm text-[var(--bm-text-secondary)]">
            Your account ({user.email}) is not linked to an active business yet. Business data
            access is restricted until your administrator completes provisioning.
          </p>
          <div className="flex justify-end pt-2">
            <Button onClick={() => void logout()}>Logout</Button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};

export const PublicOnly: React.FC = () => {
  const { user, isCheckingSession } = useAuthContext();
  const location = useLocation();

  if (isCheckingSession && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)]">
        <LoadingState message="Checking session..." />
      </div>
    );
  }

  if (user) {
    if (user.mustChangePassword) {
      return <Navigate to="/account/change-password" replace />;
    }
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={getSafeInternalRedirect(from, user.role)} replace />;
  }

  return <Outlet />;
};
