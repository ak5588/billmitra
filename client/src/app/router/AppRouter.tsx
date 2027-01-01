import React, { Suspense, lazy } from 'react';
import {
  Link,
  Navigate,
  Route,
  createBrowserRouter,
  createRoutesFromElements,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { useAuthContext } from '../providers/AuthProvider';
import { AuthLayout } from '../../layouts/AuthLayout';
import { AdminLayout } from '../../layouts/AdminLayout';
import { BusinessLayout } from '../../layouts/BusinessLayout';
import { Login } from '../../features/auth/components/Login';
import { ForcePasswordChange } from '../../features/auth/components/ForcePasswordChange';
import { LoadingState } from '../../components/ui/FeedbackStates';
import {
  PublicOnly,
  RequireAuth,
  RequireRole,
  getDefaultRouteForRole,
  getSafeInternalRedirect,
} from './RouteGuards';

const BusinessList = lazy(() =>
  import('../../features/admin/components/BusinessList').then((m) => ({ default: m.BusinessList }))
);
const CreateBusinessForm = lazy(() =>
  import('../../features/admin/components/CreateBusinessForm').then((m) => ({
    default: m.CreateBusinessForm,
  }))
);
const BusinessDetail = lazy(() =>
  import('../../features/admin/components/BusinessDetail').then((m) => ({
    default: m.BusinessDetail,
  }))
);
const ActivityLogList = lazy(() =>
  import('../../features/admin/components/ActivityLogList').then((m) => ({
    default: m.ActivityLogList,
  }))
);
const TemplateListPage = lazy(() =>
  import('../../features/templates/pages/TemplateListPage').then((m) => ({
    default: m.TemplateListPage,
  }))
);
const TemplateCreatePage = lazy(() =>
  import('../../features/templates/pages/TemplateCreatePage').then((m) => ({
    default: m.TemplateCreatePage,
  }))
);
const TemplateImportPage = lazy(() =>
  import('../../features/templates/pages/TemplateImportPage').then((m) => ({
    default: m.TemplateImportPage,
  }))
);
const TemplateDetailPage = lazy(() =>
  import('../../features/templates/pages/TemplateDetailPage').then((m) => ({
    default: m.TemplateDetailPage,
  }))
);
const TemplateEditPage = lazy(() =>
  import('../../features/templates/pages/TemplateEditPage').then((m) => ({
    default: m.TemplateEditPage,
  }))
);
const BusinessWorkspacePage = lazy(() =>
  import('../../features/company/components/BusinessWorkspacePage').then((m) => ({
    default: m.BusinessWorkspacePage,
  }))
);
const CompanyProfilePage = lazy(() =>
  import('../../features/company/components/CompanyProfilePage').then((m) => ({
    default: m.CompanyProfilePage,
  }))
);
const SettingsPage = lazy(() =>
  import('../../features/company/components/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  }))
);
const CustomerListPage = lazy(() =>
  import('../../features/customers/pages/CustomerListPage').then((m) => ({
    default: m.CustomerListPage,
  }))
);
const CustomerCreatePage = lazy(() =>
  import('../../features/customers/pages/CustomerCreatePage').then((m) => ({
    default: m.CustomerCreatePage,
  }))
);
const CustomerDetailPage = lazy(() =>
  import('../../features/customers/pages/CustomerDetailPage').then((m) => ({
    default: m.CustomerDetailPage,
  }))
);
const CustomerEditPage = lazy(() =>
  import('../../features/customers/pages/CustomerEditPage').then((m) => ({
    default: m.CustomerEditPage,
  }))
);
const ItemListPage = lazy(() =>
  import('../../features/items/pages/ItemListPage').then((m) => ({
    default: m.ItemListPage,
  }))
);
const ItemCreatePage = lazy(() =>
  import('../../features/items/pages/ItemCreatePage').then((m) => ({
    default: m.ItemCreatePage,
  }))
);
const ItemDetailPage = lazy(() =>
  import('../../features/items/pages/ItemDetailPage').then((m) => ({
    default: m.ItemDetailPage,
  }))
);
const ItemEditPage = lazy(() =>
  import('../../features/items/pages/ItemEditPage').then((m) => ({
    default: m.ItemEditPage,
  }))
);
const InvoiceDraftListPage = lazy(() =>
  import('../../features/invoice-drafts/pages/InvoiceDraftListPage').then((m) => ({
    default: m.InvoiceDraftListPage,
  }))
);
const InvoiceEditorPage = lazy(() =>
  import('../../features/invoice-drafts/pages/InvoiceEditorPage').then((m) => ({
    default: m.InvoiceEditorPage,
  }))
);
const InvoicePreviewPage = lazy(() =>
  import('../../features/invoice-drafts/pages/InvoicePreviewPage').then((m) => ({
    default: m.InvoicePreviewPage,
  }))
);
const QuotationDraftListPage = lazy(() =>
  import('../../features/quotations/pages/QuotationDraftListPage').then((m) => ({
    default: m.QuotationDraftListPage,
  }))
);
const QuotationEditorPage = lazy(() =>
  import('../../features/quotations/pages/QuotationEditorPage').then((m) => ({
    default: m.QuotationEditorPage,
  }))
);
const QuotationPreviewPage = lazy(() =>
  import('../../features/quotations/pages/QuotationPreviewPage').then((m) => ({
    default: m.QuotationPreviewPage,
  }))
);
const ChallanDraftListPage = lazy(() =>
  import('../../features/challans/pages/ChallanDraftListPage').then((m) => ({
    default: m.ChallanDraftListPage,
  }))
);
const ChallanEditorPage = lazy(() =>
  import('../../features/challans/pages/ChallanEditorPage').then((m) => ({
    default: m.ChallanEditorPage,
  }))
);
const ChallanPreviewPage = lazy(() =>
  import('../../features/challans/pages/ChallanPreviewPage').then((m) => ({
    default: m.ChallanPreviewPage,
  }))
);
const DocumentHistoryPage = lazy(() =>
  import('../../features/document-history/pages/DocumentHistoryPage').then((m) => ({
    default: m.DocumentHistoryPage,
  }))
);
const DocumentDetailsPage = lazy(() =>
  import('../../features/document-history/pages/DocumentDetailsPage').then((m) => ({
    default: m.DocumentDetailsPage,
  }))
);
const HistoricalDocumentPreviewPage = lazy(() =>
  import('../../features/document-history/pages/HistoricalDocumentPreviewPage').then((m) => ({
    default: m.HistoricalDocumentPreviewPage,
  }))
);

const LoginRoute: React.FC = () => {
  const { login, sessionError, refreshSession } = useAuthContext();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogin = async (email: string, password: string) => {
    const activeUser = await login(email, password);
    if (activeUser.mustChangePassword) {
      navigate('/account/change-password', { replace: true });
      return;
    }
    const from = (location.state as { from?: string } | null)?.from;
    navigate(getSafeInternalRedirect(from, activeUser.role), { replace: true });
  };

  return (
    <AuthLayout>
      <Login
        onLogin={handleLogin}
        initialNotice={sessionError}
        onRetryConnection={() => void refreshSession()}
      />
    </AuthLayout>
  );
};

const ChangePasswordRoute: React.FC = () => {
  const { user, changePassword, logout } = useAuthContext();
  const navigate = useNavigate();

  if (!user) return <Navigate to="/login" replace />;

  return (
    <AuthLayout>
      <ForcePasswordChange
        userEmail={user.email}
        mandatory={user.mustChangePassword}
        onChangePassword={async (curr, next) => {
          await changePassword(curr, next);
          navigate('/login', { replace: true });
        }}
        onLogout={async () => {
          await logout();
          navigate('/login', { replace: true });
        }}
        onCancel={
          user.mustChangePassword
            ? undefined
            : () => navigate(getDefaultRouteForRole(user.role))
        }
      />
    </AuthLayout>
  );
};

const AdminBusinessesRoute: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <BusinessList
      onCreateNew={() => navigate('/admin/businesses/new')}
      onSelectBusiness={(id) =>
        navigate(`/admin/businesses/${id}`, {
          state: { listSearch: location.search.replace(/^\?/, '') },
        })
      }
    />
  );
};

const AdminCreateBusinessRoute: React.FC = () => {
  const navigate = useNavigate();
  return (
    <CreateBusinessForm
      onCancel={() => navigate(-1)}
      onCreated={(created) => navigate(`/admin/businesses/${created.id}`, { replace: true })}
    />
  );
};

const AdminBusinessDetailRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch;

  if (!id) {
    return <Navigate to="/admin/businesses" replace />;
  }

  return (
    <BusinessDetail
      businessId={id}
      onBack={() =>
        navigate(listSearch ? `/admin/businesses?${listSearch}` : '/admin/businesses')
      }
    />
  );
};

const RootRedirect: React.FC = () => {
  const { user, isCheckingSession } = useAuthContext();
  if (isCheckingSession && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)]">
        <LoadingState message="Checking session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/account/change-password" replace />;
  return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
};

const NotFoundPage: React.FC = () => {
  const { user } = useAuthContext();
  const target = user ? getDefaultRouteForRole(user.role) : '/login';

  return (
    <AuthLayout>
      <div className="max-w-md w-full bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-2xl shadow-lg p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-[var(--bm-primary)]">404</p>
        <h1 className="text-2xl font-bold text-[var(--bm-text)]">Page not found</h1>
        <p className="text-sm text-[var(--bm-text-secondary)]">
          The page you requested does not exist or is not available yet.
        </p>
        <Link
          to={target}
          className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-[var(--bm-primary)] hover:bg-[var(--bm-primary-hover)] text-white"
        >
          Go back home
        </Link>
      </div>
    </AuthLayout>
  );
};

const withSuspense = (node: React.ReactNode) => (
  <Suspense
    fallback={
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)]">
        <LoadingState />
      </div>
    }
  >
    {node}
  </Suspense>
);

export const appRouter = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/" element={withSuspense(<RootRedirect />)} />

      <Route element={withSuspense(<PublicOnly />)}>
        <Route path="/login" element={withSuspense(<LoginRoute />)} />
      </Route>

      <Route element={withSuspense(<RequireAuth allowPasswordChangePage />)}>
        <Route path="/account/change-password" element={withSuspense(<ChangePasswordRoute />)} />
      </Route>

      <Route element={withSuspense(<RequireAuth />)}>
        <Route element={withSuspense(<RequireRole role="super_admin" />)}>
          <Route path="/admin" element={withSuspense(<AdminLayout />)}>
            <Route index element={<Navigate to="/admin/businesses" replace />} />
            <Route path="businesses" element={withSuspense(<AdminBusinessesRoute />)} />
            <Route path="businesses/new" element={withSuspense(<AdminCreateBusinessRoute />)} />
            <Route path="businesses/:id" element={withSuspense(<AdminBusinessDetailRoute />)} />
            <Route path="templates" element={withSuspense(<TemplateListPage />)} />
            <Route path="templates/new" element={withSuspense(<TemplateCreatePage />)} />
            <Route path="templates/import" element={withSuspense(<TemplateImportPage />)} />
            <Route path="templates/:id" element={withSuspense(<TemplateDetailPage />)} />
            <Route path="templates/:id/edit" element={withSuspense(<TemplateEditPage />)} />
            <Route path="activity" element={withSuspense(<ActivityLogList />)} />
          </Route>
        </Route>

        <Route element={withSuspense(<RequireRole role="business_owner" />)}>
          <Route element={withSuspense(<BusinessLayout />)}>
            <Route path="/dashboard" element={withSuspense(<BusinessWorkspacePage />)} />
            <Route path="/invoices" element={withSuspense(<InvoiceDraftListPage />)} />
            <Route path="/invoices/new" element={withSuspense(<InvoiceEditorPage />)} />
            <Route path="/invoices/:id/edit" element={withSuspense(<InvoiceEditorPage />)} />
            <Route path="/invoices/:id/preview" element={withSuspense(<InvoicePreviewPage />)} />
            <Route path="/quotations" element={withSuspense(<QuotationDraftListPage />)} />
            <Route path="/quotations/new" element={withSuspense(<QuotationEditorPage />)} />
            <Route path="/quotations/:id/edit" element={withSuspense(<QuotationEditorPage />)} />
            <Route path="/quotations/:id/preview" element={withSuspense(<QuotationPreviewPage />)} />
            <Route path="/challans" element={withSuspense(<ChallanDraftListPage />)} />
            <Route path="/challans/new" element={withSuspense(<ChallanEditorPage />)} />
            <Route path="/challans/:id/edit" element={withSuspense(<ChallanEditorPage />)} />
            <Route path="/challans/:id/preview" element={withSuspense(<ChallanPreviewPage />)} />
            <Route path="/documents/history" element={withSuspense(<DocumentHistoryPage />)} />
            <Route path="/documents/history/:id" element={withSuspense(<DocumentDetailsPage />)} />
            <Route
              path="/documents/history/:id/preview"
              element={withSuspense(<HistoricalDocumentPreviewPage />)}
            />
            <Route path="/customers" element={withSuspense(<CustomerListPage />)} />
            <Route path="/customers/new" element={withSuspense(<CustomerCreatePage />)} />
            <Route path="/customers/:id" element={withSuspense(<CustomerDetailPage />)} />
            <Route path="/customers/:id/edit" element={withSuspense(<CustomerEditPage />)} />
            <Route path="/items" element={withSuspense(<ItemListPage />)} />
            <Route path="/items/new" element={withSuspense(<ItemCreatePage />)} />
            <Route path="/items/:id" element={withSuspense(<ItemDetailPage />)} />
            <Route path="/items/:id/edit" element={withSuspense(<ItemEditPage />)} />
            <Route path="/company" element={withSuspense(<CompanyProfilePage />)} />
            <Route path="/settings" element={withSuspense(<SettingsPage />)} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={withSuspense(<NotFoundPage />)} />
    </>
  )
);
