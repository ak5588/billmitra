import { useState, useEffect, useCallback } from 'react';
import type { Invoice } from '../../../types';
import { invoiceService } from '../services/invoiceService';
import { ApiError } from '../../../services/api';

interface UseInvoicesOptions {
  currentUser: string | null;
  enabled: boolean;
  onUnauthorized: () => void;
}

export function useInvoices({ currentUser, enabled, onUnauthorized }: UseInvoicesOptions) {
  const [savedInvoices, setSavedInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return 'Your session has expired. Please sign in again.';
      }
      return err instanceof Error ? err.message : fallbackMessage;
    },
    [onUnauthorized]
  );

  const refreshInvoices = useCallback(async () => {
    if (!currentUser || !enabled) {
      setSavedInvoices([]);
      setError(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const list = await invoiceService.getAll();
      setSavedInvoices(list);
    } catch (err) {
      setError(handleError(err, 'Failed to load saved invoices.'));
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, enabled, handleError]);

  useEffect(() => {
    void refreshInvoices();
  }, [refreshInvoices]);

  const saveInvoice = useCallback(
    async (invoice: Invoice): Promise<Invoice | null> => {
      setIsSaving(true);
      setError(null);
      try {
        const existingById = savedInvoices.find((inv) => inv.id === invoice.id);
        if (existingById) {
          const ok = window.confirm(
            'This will overwrite the existing invoice. Do you want to save your changes?'
          );
          if (!ok) return null;

          const updated = await invoiceService.update(invoice.id, invoice);
          setSavedInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
          return updated;
        }

        const existingByNumber = savedInvoices.find(
          (inv) => inv.invoiceNumber === invoice.invoiceNumber
        );
        if (existingByNumber) {
          const ok = window.confirm(
            `An invoice with number "${invoice.invoiceNumber}" already exists. Overwrite it?`
          );
          if (!ok) return null;

          const updated = await invoiceService.update(existingByNumber.id, invoice);
          setSavedInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
          return updated;
        }

        const created = await invoiceService.create(invoice);
        setSavedInvoices((prev) => [created, ...prev]);
        return created;
      } catch (err) {
        const message = handleError(err, 'Failed to save invoice.');
        setError(message);
        alert(message);
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [savedInvoices, handleError]
  );

  const deleteInvoice = useCallback(
    async (id: string): Promise<boolean> => {
      if (!window.confirm('Are you sure you want to delete this invoice?')) return false;
      try {
        await invoiceService.remove(id);
        setSavedInvoices((prev) => prev.filter((inv) => inv.id !== id));
        return true;
      } catch (err) {
        const message = handleError(err, 'Failed to delete invoice.');
        alert(message);
        return false;
      }
    },
    [handleError]
  );

  const downloadInvoicePdf = useCallback(
    async (invoice: Invoice): Promise<void> => {
      try {
        await invoiceService.downloadPdf(invoice.id, invoice.invoiceNumber);
      } catch (err) {
        const message = handleError(err, 'Failed to download PDF.');
        alert(message);
      }
    },
    [handleError]
  );

  return {
    savedInvoices,
    isLoading,
    isSaving,
    error,
    refreshInvoices,
    saveInvoice,
    deleteInvoice,
    downloadInvoicePdf,
  };
}
