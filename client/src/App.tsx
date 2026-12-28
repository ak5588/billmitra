import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { STORAGE_KEYS } from './constants';
import { useAuth } from './features/auth/hooks/useAuth';
import { Login } from './features/auth/components/Login';
import { ForcePasswordChange } from './features/auth/components/ForcePasswordChange';
import { useInvoices } from './features/invoices/hooks/useInvoices';
import { InvoiceForm } from './features/invoices/components/InvoiceForm';
import { InvoicePreview } from './features/invoices/components/InvoicePreview';
import { TemplateSelector } from './features/invoices/components/TemplateSelector';
import { SavedInvoices } from './features/invoices/components/SavedInvoices';
import { EmailModal } from './features/invoices/components/EmailModal';
import {
  calculateTotals,
  createInitialInvoice,
  getNextInvoiceNumber,
} from './features/invoices/utils/invoice';
import { generateInvoicePdfFromElement } from './features/invoices/utils/pdf';
import { useLocalStorage } from './hooks/useLocalStorage';
import { Header } from './layouts/Header';
import type { AppView, Invoice, LineItem, MobileView, TemplateId, Theme } from './types';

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

  const canAccessBusinessInvoices =
    user?.role === 'business_owner' && Boolean(user.businessId) && !user.mustChangePassword;

  const {
    savedInvoices,
    isLoading: isLoadingInvoices,
    isSaving,
    error: invoicesError,
    refreshInvoices,
    saveInvoice,
    deleteInvoice,
    downloadInvoicePdf,
  } = useInvoices({
    currentUser,
    enabled: canAccessBusinessInvoices,
    onUnauthorized: () => clearSession('Your session has expired. Please sign in again.'),
  });

  const logoKey = currentUser ? `${currentUser}_${STORAGE_KEYS.LOGO}` : null;
  const signatureKey = currentUser ? `${currentUser}_${STORAGE_KEYS.SIGNATURE}` : null;
  const companyNameKey = currentUser ? `${currentUser}_${STORAGE_KEYS.COMPANY_NAME}` : null;
  const themeKey = currentUser ? `${currentUser}_${STORAGE_KEYS.THEME}` : STORAGE_KEYS.THEME;

  const [companyLogo, setCompanyLogo] = useLocalStorage<string | undefined>(logoKey, undefined);
  const [companySignature, setCompanySignature] = useLocalStorage<string | undefined>(
    signatureKey,
    undefined
  );
  const [companyName, setCompanyName] = useLocalStorage<string>(companyNameKey, 'Your Company LLC');
  const [theme, setTheme] = useLocalStorage<Theme>(themeKey, 'light');

  const [invoice, setInvoice] = useState<Invoice>(() =>
    createInitialInvoice({
      companyName: 'Your Company LLC',
    })
  );
  const [activeTemplate, setActiveTemplate] = useState<TemplateId>('modern');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [view, setView] = useState<AppView>('creator');
  const [mobileView, setMobileView] = useState<MobileView>('form');
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const invoicePreviewRef = useRef<HTMLDivElement>(null);
  const prevUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevUserRef.current === currentUser) return;
    prevUserRef.current = currentUser;

    if (!currentUser) return;

    const readBranding = <T,>(key: string, fallback: T): T => {
      try {
        const raw = localStorage.getItem(key);
        if (raw && raw !== 'undefined') return JSON.parse(raw) as T;
      } catch {
        // ignore corrupted storage
      }
      return fallback;
    };

    setInvoice(
      createInitialInvoice({
        companyName: readBranding(`${currentUser}_${STORAGE_KEYS.COMPANY_NAME}`, 'Your Company LLC'),
        companyLogo: readBranding<string | undefined>(
          `${currentUser}_${STORAGE_KEYS.LOGO}`,
          undefined
        ),
        signature: readBranding<string | undefined>(
          `${currentUser}_${STORAGE_KEYS.SIGNATURE}`,
          undefined
        ),
      })
    );
    setView('creator');
    setMobileView('form');
  }, [currentUser]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const { subtotal, taxAmount, total } = useMemo(
    () => calculateTotals(invoice.items, invoice.taxRate),
    [invoice.items, invoice.taxRate]
  );

  const handleLogout = useCallback(async () => {
    if (!window.confirm('Are you sure you want to logout?')) return;
    setLogoutError(null);
    try {
      await logout();
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Logout failed. Please try again.');
    }
  }, [logout]);

  const handleDirectLogout = useCallback(async () => {
    setLogoutError(null);
    try {
      await logout();
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Logout failed. Please try again.');
    }
  }, [logout]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, [setTheme]);

  const handleInvoiceChange = useCallback(
    <K extends keyof Invoice>(key: K, value: Invoice[K]) => {
      if (key === 'companyLogo') setCompanyLogo(value as string | undefined);
      if (key === 'signature') setCompanySignature(value as string | undefined);
      if (key === 'companyName') setCompanyName(value as string);
      setInvoice((prev) => ({ ...prev, [key]: value }));
    },
    [setCompanyLogo, setCompanySignature, setCompanyName]
  );

  const handleItemChange = useCallback((index: number, updatedItem: LineItem) => {
    setInvoice((prev) => {
      const nextItems = [...prev.items];
      nextItems[index] = updatedItem;
      return { ...prev, items: nextItems };
    });
  }, []);

  const handleAddItem = useCallback(() => {
    setInvoice((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: '',
          quantity: 1,
          price: 0,
        },
      ],
    }));
  }, []);

  const handleRemoveItem = useCallback((index: number) => {
    setInvoice((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  }, []);

  const handleSaveInvoice = useCallback(async () => {
    const saved = await saveInvoice(invoice);
    if (saved) {
      setInvoice((prev) => ({
        ...prev,
        id: saved.id,
        _id: saved._id,
        fileLink: saved.fileLink,
      }));
      alert('Invoice saved successfully!');
    }
  }, [invoice, saveInvoice]);

  const handleLoadInvoice = useCallback(
    (id: string) => {
      const loaded = savedInvoices.find((inv) => inv.id === id);
      if (!loaded) return;
      setInvoice(loaded);
      setView('creator');
      setMobileView('form');
    },
    [savedInvoices]
  );

  const handleDeleteInvoice = useCallback(
    async (id: string) => {
      const deleted = await deleteInvoice(id);
      if (deleted && invoice.id === id) {
        setInvoice(
          createInitialInvoice({
            companyName,
            companyLogo,
            signature: companySignature,
            invoiceNumber: getNextInvoiceNumber(savedInvoices.filter((inv) => inv.id !== id)),
          })
        );
      }
    },
    [deleteInvoice, invoice.id, companyName, companyLogo, companySignature, savedInvoices]
  );

  const handleNewInvoice = useCallback(() => {
    setInvoice(
      createInitialInvoice({
        companyName,
        companyLogo,
        signature: companySignature,
        invoiceNumber: getNextInvoiceNumber(savedInvoices),
      })
    );
    setView('creator');
    setMobileView('form');
  }, [companyName, companyLogo, companySignature, savedInvoices]);

  const handleGeneratePdf = useCallback(async (): Promise<boolean> => {
    if (!invoicePreviewRef.current) return false;
    setIsGeneratingPdf(true);
    try {
      await generateInvoicePdfFromElement(invoicePreviewRef.current, invoice.invoiceNumber);
      return true;
    } catch (err) {
      console.error('PDF generation error:', err);
      alert(err instanceof Error ? err.message : 'Failed to generate PDF.');
      return false;
    } finally {
      setIsGeneratingPdf(false);
    }
  }, [invoice.invoiceNumber]);

  const handleSendEmail = useCallback(
    async (to: string, subject: string, body: string) => {
      const pdfOk = await handleGeneratePdf();
      if (!pdfOk) return;

      const mailtoLink = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(
        subject
      )}&body=${encodeURIComponent(body)}`;
      window.location.href = mailtoLink;
      setIsEmailModalOpen(false);

      window.setTimeout(() => {
        alert(
          'Your PDF has been downloaded. Please remember to attach it to the email draft that just opened.'
        );
      }, 500);
    },
    [handleGeneratePdf]
  );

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
        onLogout={handleDirectLogout}
      />
    );
  }

  // Super Admin authenticated entry state (Phase 2 will implement the full portal).
  if (user.role === 'super_admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 px-4 py-8">
        <div className="max-w-lg w-full bg-white dark:bg-gray-800 shadow-xl rounded-2xl p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b dark:border-gray-700 pb-4">
            <div>
              <h1 className="text-2xl font-bold text-primary">BillMitra Administration</h1>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Signed in as <span className="font-semibold text-gray-900 dark:text-white">{user.email}</span>
              </p>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-primary/10 text-primary">
              Super Admin
            </span>
          </div>

          <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4 text-sm text-blue-900 dark:text-blue-200 space-y-2">
            <p className="font-semibold">Phase 1 authentication foundation is active.</p>
            <p>
              The full Super Admin portal (business provisioning, company profile management,
              visibility controls, and template assignments) is scheduled for Phase 2.
            </p>
            <p className="text-xs opacity-80">
              Super Admin accounts are intentionally separated from business invoice data.
            </p>
          </div>

          {logoutError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {logoutError}
            </p>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleToggleTheme}
              className="px-3 py-2 text-sm rounded-md bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-600"
            >
              Switch to {theme === 'light' ? 'Dark' : 'Light'} Mode
            </button>
            <button
              type="button"
              onClick={() => void handleDirectLogout()}
              className="px-4 py-2 text-sm font-medium rounded-md text-white bg-red-500 hover:bg-red-600"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Business owner without a verified business link (businesses collection lands in Phase 2).
  if (!user.businessId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 px-4 py-8">
        <div className="max-w-lg w-full bg-white dark:bg-gray-800 shadow-xl rounded-2xl p-8 space-y-6">
          <div className="border-b dark:border-gray-700 pb-4">
            <h1 className="text-2xl font-bold text-primary">Business Setup Pending</h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Signed in as <span className="font-semibold text-gray-900 dark:text-white">{user.email}</span>
            </p>
          </div>

          <p className="text-sm text-gray-700 dark:text-gray-300">
            Your account is not linked to an active business yet. Business data access is
            restricted until your administrator completes business provisioning.
          </p>

          {logoutError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {logoutError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleDirectLogout()}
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
    <div className="min-h-screen font-sans text-gray-800 dark:text-gray-200">
      <Header
        currentUser={user.email}
        theme={theme}
        view={view}
        onToggleTheme={handleToggleTheme}
        onChangeView={setView}
        onNewInvoice={handleNewInvoice}
        onLogout={() => void handleLogout()}
      />

      {sessionError && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-900/30 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-sm text-amber-800 dark:text-amber-200 flex items-center justify-center gap-3"
        >
          <span>{sessionError}</span>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {logoutError && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-900/30 border-b border-red-200 dark:border-red-800 px-4 py-2 text-sm text-red-700 dark:text-red-300 text-center"
        >
          {logoutError}
        </div>
      )}

      <main className="container mx-auto p-4 sm:p-6 lg:p-8">
        {view === 'creator' ? (
          <>
            <div className="lg:hidden mb-4 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg flex">
              <button
                type="button"
                onClick={() => setMobileView('form')}
                className={`w-1/2 py-2 text-sm font-bold rounded-md transition-colors ${
                  mobileView === 'form'
                    ? 'bg-white dark:bg-gray-800 shadow'
                    : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                onClick={() => setMobileView('preview')}
                className={`w-1/2 py-2 text-sm font-bold rounded-md transition-colors ${
                  mobileView === 'preview'
                    ? 'bg-white dark:bg-gray-800 shadow'
                    : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                Preview
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
              <div className={`lg:col-span-2 ${mobileView === 'preview' ? 'hidden lg:block' : ''}`}>
                <InvoiceForm
                  invoice={invoice}
                  onInvoiceChange={handleInvoiceChange}
                  onItemChange={handleItemChange}
                  onAddItem={handleAddItem}
                  onRemoveItem={handleRemoveItem}
                  subtotal={subtotal}
                  taxAmount={taxAmount}
                  total={total}
                />
              </div>

              <div className={`lg:col-span-3 ${mobileView === 'form' ? 'hidden lg:block' : ''}`}>
                <div className="sticky top-24">
                  <div className="bg-white dark:bg-gray-800 p-4 sm:p-6 rounded-lg shadow-lg">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-4">
                      <h2 className="text-xl font-semibold">Invoice Preview</h2>
                      <TemplateSelector
                        activeTemplate={activeTemplate}
                        onSelect={setActiveTemplate}
                      />
                    </div>
                    <div
                      ref={invoicePreviewRef}
                      className="border border-gray-200 dark:border-gray-700 rounded-lg bg-white overflow-hidden"
                    >
                      <InvoicePreview
                        invoice={invoice}
                        template={activeTemplate}
                        subtotal={subtotal}
                        taxAmount={taxAmount}
                        total={total}
                      />
                    </div>
                  </div>

                  <div className="mt-6 hidden lg:flex space-x-3">
                    <button
                      type="button"
                      onClick={() => void handleGeneratePdf()}
                      disabled={isGeneratingPdf}
                      className="flex-1 bg-primary hover:bg-primary-dark text-white font-bold py-3 px-6 rounded-lg transition duration-200 disabled:bg-primary-light disabled:cursor-not-allowed"
                    >
                      {isGeneratingPdf ? 'Generating...' : 'Download PDF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEmailModalOpen(true)}
                      className="flex-1 bg-white dark:bg-gray-700 text-primary dark:text-primary-light border-2 border-primary font-bold py-3 px-6 rounded-lg hover:bg-primary/10 transition duration-200"
                    >
                      Email Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveInvoice()}
                      disabled={isSaving}
                      className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-6 rounded-lg transition duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isSaving ? 'Saving...' : 'Save Invoice'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm p-3 border-t dark:border-gray-700 shadow-lg z-10 flex space-x-2">
              <button
                type="button"
                onClick={() => void handleGeneratePdf()}
                disabled={isGeneratingPdf}
                className="flex-1 bg-primary hover:bg-primary-dark text-white font-bold py-3 px-4 rounded-lg transition duration-200 disabled:bg-primary-light disabled:cursor-not-allowed text-sm"
              >
                {isGeneratingPdf ? '...' : 'PDF'}
              </button>
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(true)}
                className="flex-1 bg-white dark:bg-gray-700 text-primary dark:text-primary-light border-2 border-primary font-bold py-3 px-4 rounded-lg hover:bg-primary/10 transition duration-200 text-sm"
              >
                Email
              </button>
              <button
                type="button"
                onClick={() => void handleSaveInvoice()}
                disabled={isSaving}
                className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-200 disabled:opacity-60 text-sm"
              >
                {isSaving ? '...' : 'Save'}
              </button>
            </div>
            <div className="lg:hidden h-20" />
          </>
        ) : (
          <SavedInvoices
            invoices={savedInvoices}
            isLoading={isLoadingInvoices}
            error={invoicesError}
            onLoad={handleLoadInvoice}
            onDelete={(id) => void handleDeleteInvoice(id)}
            onDownloadPdf={downloadInvoicePdf}
            onRetry={() => void refreshInvoices()}
          />
        )}
      </main>

      {isEmailModalOpen && (
        <EmailModal
          invoice={invoice}
          onClose={() => setIsEmailModalOpen(false)}
          onSend={handleSendEmail}
        />
      )}
    </div>
  );
};

export default App;
