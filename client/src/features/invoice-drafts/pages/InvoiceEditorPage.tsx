import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UNIT_SUGGESTIONS } from '../../../constants/master';
import { ApiError } from '../../../services/api';
import type { CustomerDTO } from '../../customers/types';
import type { ItemDTO } from '../../items/types';
import { invoiceDraftService, type LineRequestPayload } from '../services/invoiceDraftService';
import {
  EMPTY_PARTY,
  createClientKey,
  createEmptyInvoiceLine,
  formatPaiseINR,
  type DiscountType,
  type DocumentDTO,
  type DocumentLineDTO,
  type DocumentPartySnapshot,
  type DocumentTotalsDTO,
  type InvoiceEditorConfigDTO,
  type InvoiceLineForm,
  type TaxMode,
} from '../types';
import { CustomerSearch } from '../components/CustomerSearch';
import { CatalogItemSearch } from '../components/CatalogItemSearch';
import { QuickCreateCustomerDialog } from '../components/QuickCreateCustomerDialog';
import { QuickCreateItemDialog } from '../components/QuickCreateItemDialog';
import { InvoiceTotalsCard } from '../components/InvoiceTotalsCard';
import { InvoiceIssueConfirmation } from '../components/InvoiceIssueConfirmation';
import {
  DocumentCompletionDialog,
  useDocumentCompletion,
} from '../../document-completion';
import { Button } from '../../../components/ui/Button';
import { UnsavedChangesDialog } from '../../../components/ui/UnsavedChangesDialog';
import { useUnsavedNavigationGuard } from '../../../hooks/useUnsavedNavigationGuard';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PlusIcon, CloseIcon } from '../../../components/ui/Icons';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-2.5 py-1.5 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40 focus:border-[var(--bm-primary)]';
const LABEL_CLASS = 'block text-xs font-medium text-[var(--bm-text-secondary)] mb-1';

function toLinePayload(line: InvoiceLineForm, taxMode: TaxMode): LineRequestPayload {
  return {
    lineId: line.lineId,
    catalogItemId: line.catalogItemId,
    itemType: line.itemType,
    name: line.name.trim(),
    description: line.description.trim(),
    unit: line.unit.trim(),
    hsnSacCode: line.hsnSacCode.trim(),
    quantity: line.quantity.trim() || '0',
    unitRate: line.unitRate.trim() || '0',
    priceIncludesGst: taxMode === 'gst' ? line.priceIncludesGst : false,
    taxClassification: taxMode === 'gst' ? line.taxClassification : 'non_gst',
    gstRate: taxMode === 'gst' ? (line.gstRate.trim() || null) : null,
    discount: {
      type: line.discountType,
      value: line.discountType === 'none' ? null : (line.discountValue.trim() || '0'),
    },
  };
}

function hydrateLineFromDto(dto: DocumentLineDTO): InvoiceLineForm {
  return {
    lineId: dto.lineId,
    catalogItemId: dto.catalogItemId,
    itemType: dto.itemType,
    name: dto.name,
    description: dto.description,
    unit: dto.unit,
    hsnSacCode: dto.hsnSacCode,
    quantity: dto.quantity,
    unitRate: dto.unitRate,
    priceIncludesGst: dto.priceIncludesGst,
    taxClassification: dto.taxClassification,
    gstRate: dto.gstRate ?? '',
    discountType: dto.discountType,
    discountValue: dto.discountValue ?? '',
  };
}

function snapshotFormState(state: {
  taxMode: TaxMode;
  placeOfSupplyCode: string;
  customerId: string | null;
  customer: DocumentPartySnapshot;
  lines: InvoiceLineForm[];
  terms: string;
  notes: string;
}): string {
  return JSON.stringify(state);
}

export const InvoiceEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNewRoute = !id;

  const [config, setConfig] = useState<InvoiceEditorConfigDTO | null>(null);
  const [persistedDoc, setPersistedDoc] = useState<DocumentDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Authoritative editable form state (kept in memory only — never localStorage/sessionStorage!)
  const [taxMode, setTaxMode] = useState<TaxMode>('non_gst');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customer, setCustomer] = useState<DocumentPartySnapshot>({
    ...EMPTY_PARTY,
    billingAddress: { ...EMPTY_PARTY.billingAddress },
    shippingAddress: { ...EMPTY_PARTY.shippingAddress },
  });
  const [lines, setLines] = useState<InvoiceLineForm[]>([]);
  const [expandedLines, setExpandedLines] = useState<Set<string>>(new Set());
  const [showShipping, setShowShipping] = useState(false);
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [savedSnapshot, setSavedSnapshot] = useState('');

  // Server calculation state
  const [calcLinesById, setCalcLinesById] = useState<Map<string, DocumentLineDTO>>(new Map());
  const [totals, setTotals] = useState<DocumentTotalsDTO | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isCalcStale, setIsCalcStale] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  // Save & dialogs state
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveErrorCode, setSaveErrorCode] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [quickCustomerSeed, setQuickCustomerSeed] = useState('');
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [quickItemSeed, setQuickItemSeed] = useState('');

  // Refs for concurrency safety, idempotency, and keyboard focus
  const createIdempotencyKeyRef = useRef<string>(createClientKey());
  const ambiguousCreateFingerprintRef = useRef<string | null>(null);
  const latestSnapshotRef = useRef<string>('');
  const submittingRef = useRef(false);
  const calcSeqRef = useRef(0);
  const calcAbortRef = useRef<AbortController | null>(null);
  const customerSearchRef = useRef<HTMLInputElement | null>(null);
  const itemSearchRef = useRef<HTMLInputElement | null>(null);
  const lastAddedLineIdRef = useRef<string | null>(null);
  const pendingFocusLineRef = useRef<string | null>(null);

  const hydrateFromDocument = useCallback((doc: DocumentDTO) => {
    setPersistedDoc(doc);
    setTaxMode(doc.taxContext.taxMode);
    setPlaceOfSupplyCode(doc.taxContext.placeOfSupplyCode || '');
    setCustomerId(doc.customerId);
    const party: DocumentPartySnapshot = {
      ...EMPTY_PARTY,
      ...doc.customerSnapshot,
      billingAddress: { ...EMPTY_PARTY.billingAddress, ...doc.customerSnapshot?.billingAddress },
      shippingAddress: { ...EMPTY_PARTY.shippingAddress, ...doc.customerSnapshot?.shippingAddress },
    };
    setCustomer(party);
    const hasShip = Object.values(party.shippingAddress).some((v) => v.trim() !== '');
    setShowShipping(hasShip);
    const hydratedLines = (doc.lines || []).map(hydrateLineFromDto);
    setLines(hydratedLines);
    setTerms(doc.terms || '');
    setNotes(doc.notes || '');
    setTotals(doc.totals);
    setCalcLinesById(new Map((doc.lines || []).map((l) => [l.lineId, l])));
    setIsCalcStale(false);
    setCalcError(null);
    setSavedSnapshot(
      snapshotFormState({
        taxMode: doc.taxContext.taxMode,
        placeOfSupplyCode: doc.taxContext.placeOfSupplyCode || '',
        customerId: doc.customerId,
        customer: party,
        lines: hydratedLines,
        terms: doc.terms || '',
        notes: doc.notes || '',
      })
    );
  }, []);

  const loadInitial = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const cfg = await invoiceDraftService.getConfig(signal);
        if (signal?.aborted) return;
        setConfig(cfg);

        if (id) {
          const res = await invoiceDraftService.getById(id, signal, 'invoice');
          if (signal?.aborted) return;
          if (res.document.status === 'issuance_pending') {
            setLoadError(
              'This invoice has an issuance operation in progress and cannot be edited.'
            );
            setPersistedDoc(res.document);
            return;
          }
          if (res.document.status === 'issued') {
            setLoadError('Issued invoices are immutable and cannot be edited.');
            setPersistedDoc(res.document);
            return;
          }
          hydrateFromDocument(res.document);
        } else {
          const initialTax = cfg.taxConfig.defaultTaxMode;
          const initialPos = cfg.taxConfig.registrationStateCode || '';
          const initialTerms = cfg.invoiceDefaults.terms || '';
          const initialNotes = cfg.invoiceDefaults.notes || '';
          const emptyParty: DocumentPartySnapshot = {
            ...EMPTY_PARTY,
            billingAddress: { ...EMPTY_PARTY.billingAddress },
            shippingAddress: { ...EMPTY_PARTY.shippingAddress },
          };
          setTaxMode(initialTax);
          setPlaceOfSupplyCode(initialPos);
          setCustomerId(null);
          setCustomer(emptyParty);
          setLines([]);
          setTerms(initialTerms);
          setNotes(initialNotes);
          setTotals(null);
          setCalcLinesById(new Map());
          setSavedSnapshot(
            snapshotFormState({
              taxMode: initialTax,
              placeOfSupplyCode: initialPos,
              customerId: null,
              customer: emptyParty,
              lines: [],
              terms: initialTerms,
              notes: initialNotes,
            })
          );
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load invoice editor.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [hydrateFromDocument, id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadInitial(controller.signal);
    return () => controller.abort();
  }, [loadInitial]);

  // Focus newly added line's quantity input smoothly
  useEffect(() => {
    const addedId = lastAddedLineIdRef.current;
    if (!addedId) return;
    lastAddedLineIdRef.current = null;
    const qtyEl = document.querySelector<HTMLInputElement>(`[data-line-qty="${addedId}"]`);
    if (qtyEl) {
      qtyEl.focus();
      qtyEl.select();
    }
  }, [lines]);

  const currentSnapshot = useMemo(
    () =>
      snapshotFormState({
        taxMode,
        placeOfSupplyCode,
        customerId,
        customer,
        lines,
        terms,
        notes,
      }),
    [taxMode, placeOfSupplyCode, customerId, customer, lines, terms, notes]
  );

  useEffect(() => {
    latestSnapshotRef.current = currentSnapshot;
  }, [currentSnapshot]);

  const isDirty = savedSnapshot !== '' && currentSnapshot !== savedSnapshot;
  const navBypassRef = useRef<(to: string, opts?: { replace?: boolean }) => void>(navigate);
  const lastSavedDocRef = useRef<DocumentDTO | null>(null);

  // Server-authoritative debounced calculation (only when calc-relevant inputs change!)
  const calcSignature = useMemo(() => {
    const lineInputs = lines
      .filter((l) => l.name.trim().length > 0)
      .map((l) => toLinePayload(l, taxMode));
    return JSON.stringify({ taxMode, placeOfSupplyCode, lineInputs });
  }, [lines, placeOfSupplyCode, taxMode]);

  const isFirstCalcRef = useRef(true);
  useEffect(() => {
    if (isLoading || !config) return;
    if (isFirstCalcRef.current) {
      isFirstCalcRef.current = false;
      if (id) return; // Already hydrated server totals on edit load.
    }

    const parsed = JSON.parse(calcSignature) as {
      taxMode: TaxMode;
      placeOfSupplyCode: string;
      lineInputs: LineRequestPayload[];
    };

    if (parsed.lineInputs.length === 0) {
      calcAbortRef.current?.abort();
      setTotals(null);
      setCalcLinesById(new Map());
      setCalcError(null);
      setIsCalcStale(false);
      setIsCalculating(false);
      return;
    }

    // Immediately abort any older in-flight calculation and mark displayed totals stale!
    calcAbortRef.current?.abort();
    setIsCalcStale(true);
    const seq = ++calcSeqRef.current;

    const timer = window.setTimeout(async () => {
      calcAbortRef.current?.abort();
      const controller = new AbortController();
      calcAbortRef.current = controller;
      setIsCalculating(true);
      setCalcError(null);
      try {
        const res = await invoiceDraftService.calculate(
          {
            taxMode: parsed.taxMode,
            placeOfSupplyCode: parsed.placeOfSupplyCode,
            lines: parsed.lineInputs,
          },
          controller.signal
        );
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setTotals(res.totals);
        setCalcLinesById(new Map(res.lines.map((l) => [l.lineId, l])));
        setIsCalcStale(false);
      } catch (err) {
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setCalcError(err instanceof Error ? err.message : 'Server calculation failed.');
        setIsCalcStale(true);
      } finally {
        if (!controller.signal.aborted && seq === calcSeqRef.current) {
          setIsCalculating(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
    };
  }, [calcSignature, config, id, isLoading]);

  useEffect(() => {
    return () => calcAbortRef.current?.abort();
  }, []);

  const defaultGstRate = useMemo(() => {
    const rates = config?.taxConfig.permittedGstRates || [];
    if (rates.includes('18')) return '18';
    return rates[0] || '';
  }, [config]);

  const applySelectedCustomer = (c: CustomerDTO) => {
    setCustomerId(c.id);
    setCustomer({
      name: c.name || '',
      contactPerson: c.contactPerson || '',
      phone: c.phone || '',
      whatsapp: c.whatsapp || '',
      email: c.email || '',
      gstin: c.gstin || '',
      pan: c.pan || '',
      billingAddress: { ...EMPTY_PARTY.billingAddress, ...c.billingAddress },
      shippingAddress: { ...EMPTY_PARTY.shippingAddress, ...c.shippingAddress },
    });
    if (c.billingAddress?.stateCode && taxMode === 'gst') {
      setPlaceOfSupplyCode(c.billingAddress.stateCode);
    }
    const hasShip = Object.values(c.shippingAddress || {}).some((v) => String(v || '').trim() !== '');
    setShowShipping(hasShip);
    itemSearchRef.current?.focus();
  };

  const addLineFromCatalogItem = (it: ItemDTO) => {
    const nextLine: InvoiceLineForm = {
      lineId: createClientKey(),
      catalogItemId: it.id,
      itemType: it.type,
      name: it.name,
      description: it.description || '',
      unit: it.unit || '',
      hsnSacCode: it.hsnSacCode || '',
      quantity: '1',
      unitRate: it.defaultRate ?? '0',
      priceIncludesGst: taxMode === 'gst' ? Boolean(it.priceIncludesGst) : false,
      taxClassification:
        taxMode === 'gst' ? (it.taxClassification ?? 'taxable') : 'non_gst',
      gstRate: taxMode === 'gst' ? (it.defaultGstRate ?? defaultGstRate) : '',
      discountType: 'none',
      discountValue: '',
    };
    lastAddedLineIdRef.current = nextLine.lineId;
    setLines((prev) => [...prev, nextLine]);
  };

  const addManualLine = (initialName = '') => {
    const nextLine = createEmptyInvoiceLine(taxMode, defaultGstRate);
    nextLine.name = initialName;
    lastAddedLineIdRef.current = nextLine.lineId;
    setLines((prev) => [...prev, nextLine]);
  };

  const updateLine = (lineId: string, patch: Partial<InvoiceLineForm>) => {
    setLines((prev) => prev.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));
  };

  const removeLine = (lineId: string) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.lineId === lineId);
      const next = prev.filter((l) => l.lineId !== lineId);
      if (next.length === 0) {
        pendingFocusLineRef.current = '__ITEM_SEARCH__';
      } else {
        const neighbor = next[Math.min(idx, next.length - 1)];
        pendingFocusLineRef.current = neighbor.lineId;
      }
      return next;
    });
    setExpandedLines((prev) => {
      const next = new Set(prev);
      next.delete(lineId);
      return next;
    });
  };

  useEffect(() => {
    const target = pendingFocusLineRef.current;
    if (!target) return;
    pendingFocusLineRef.current = null;
    if (target === '__ITEM_SEARCH__') {
      itemSearchRef.current?.focus();
    } else {
      document.querySelector<HTMLInputElement>(`[data-line-qty="${target}"]`)?.focus();
    }
  }, [lines]);

  const toggleExpandLine = (lineId: string) => {
    setExpandedLines((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  };

  const handleSave = useCallback(
    async (options?: {
      previewAfter?: boolean;
      leaveAfter?: boolean;
      skipRouteReplace?: boolean;
    }): Promise<boolean> => {
      if (isSaving || submittingRef.current) return false;
      if (lines.some((l) => !l.name.trim())) {
        setSaveError('Every invoice line requires an item name or description.');
        return false;
      }

      setSaveError(null);
      setSaveErrorCode(null);
      setSaveNotice(null);
      submittingRef.current = true;
      setIsSaving(true);

      const snapshotAtSaveStart = latestSnapshotRef.current;
      const payload = {
        taxMode,
        placeOfSupplyCode,
        customerId,
        customerSnapshot: customer,
        lines: lines.map((l) => toLinePayload(l, taxMode)),
        terms,
        notes,
      };
      const payloadFingerprint = JSON.stringify(payload);

      // Never silently reuse an idempotency key with a changed payload after an ambiguous create failure.
      if (
        !persistedDoc &&
        ambiguousCreateFingerprintRef.current !== null &&
        ambiguousCreateFingerprintRef.current !== payloadFingerprint
      ) {
        setSaveErrorCode('AMBIGUOUS_CREATE_MODIFIED');
        setSaveError(
          'Your previous save attempt had an unclear network outcome and you edited the draft afterwards. Check Saved Drafts before retrying, or click "Start New Draft Save" below.'
        );
        submittingRef.current = false;
        setIsSaving(false);
        return false;
      }

      try {
        let saved: DocumentDTO;
        if (!persistedDoc) {
          const res = await invoiceDraftService.createDraft(
            payload,
            createIdempotencyKeyRef.current
          );
          ambiguousCreateFingerprintRef.current = null;
          saved = res.document;
        } else {
          const res = await invoiceDraftService.updateDraft(
            persistedDoc.id,
            persistedDoc.revision,
            payload,
            'invoice'
          );
          saved = res.document;
        }

        const editedDuringSave = latestSnapshotRef.current !== snapshotAtSaveStart;
        lastSavedDocRef.current = saved;

        if (editedDuringSave) {
          // Preserve newer unsaved edits! Update only authoritative persisted metadata & saved baseline.
          setPersistedDoc(saved);
          const party: DocumentPartySnapshot = {
            ...EMPTY_PARTY,
            ...saved.customerSnapshot,
            billingAddress: { ...EMPTY_PARTY.billingAddress, ...saved.customerSnapshot?.billingAddress },
            shippingAddress: { ...EMPTY_PARTY.shippingAddress, ...saved.customerSnapshot?.shippingAddress },
          };
          setSavedSnapshot(
            snapshotFormState({
              taxMode: saved.taxContext.taxMode,
              placeOfSupplyCode: saved.taxContext.placeOfSupplyCode || '',
              customerId: saved.customerId,
              customer: party,
              lines: (saved.lines || []).map(hydrateLineFromDto),
              terms: saved.terms || '',
              notes: saved.notes || '',
            })
          );
          setSaveNotice(
            `Draft saved (revision ${saved.revision}). Your newer unsaved edits were preserved.`
          );
          if (isNewRoute && !options?.skipRouteReplace) {
            navBypassRef.current(`/invoices/${saved.id}/edit`, { replace: true });
          }
          return true;
        }

        hydrateFromDocument(saved);
        setSaveNotice(`Draft saved (revision ${saved.revision}). No invoice number allocated.`);

        if (options?.previewAfter) {
          navBypassRef.current(`/invoices/${saved.id}/preview?rev=${saved.revision}`);
          return true;
        }
        if (options?.leaveAfter) {
          navBypassRef.current('/invoices');
          return true;
        }
        if (isNewRoute && !options?.skipRouteReplace) {
          navBypassRef.current(`/invoices/${saved.id}/edit`, { replace: true });
        }
        return true;
      } catch (err) {
        if (err instanceof ApiError) {
          if (!persistedDoc && (err.status === 0 || err.status >= 500)) {
            ambiguousCreateFingerprintRef.current = payloadFingerprint;
          }
          setSaveErrorCode(err.code);
          setSaveError(err.message);
        } else {
          if (!persistedDoc) {
            ambiguousCreateFingerprintRef.current = payloadFingerprint;
          }
          setSaveError(err instanceof Error ? err.message : 'Failed to save invoice draft.');
        }
        return false;
      } finally {
        submittingRef.current = false;
        setIsSaving(false);
      }
    },
    [
      customer,
      customerId,
      hydrateFromDocument,
      isNewRoute,
      isSaving,
      lines,
      navigate,
      notes,
      persistedDoc,
      placeOfSupplyCode,
      taxMode,
      terms,
    ]
  );

  const navGuard = useUnsavedNavigationGuard({
    isDirty,
    isSaving,
    documentLabel: 'Invoice Draft',
    onSave: () => handleSave({ skipRouteReplace: true }),
  });
  navBypassRef.current = navGuard.navigateBypassingGuard;

  const completion = useDocumentCompletion({
    docType: 'invoice',
    taxMode,
    capabilities: config?.capabilities,
    isDirty,
    isBusyExternally: isSaving,
    saveAndReturnDoc: async () => {
      const ok = await handleSave({ skipRouteReplace: true });
      return ok ? lastSavedDocRef.current : null;
    },
    getPersistedDoc: () => persistedDoc,
    customerName: customer.name,
    lineCount: lines.length,
    onIssued: (issuedDoc) => {
      navBypassRef.current(`/documents/history/${issuedDoc.id}?type=invoice&completed=1`, {
        replace: true,
      });
    },
    onPending: (_docId, msg) => {
      setSaveError(msg);
    },
  });

  const handleSafeCancel = useCallback(() => {
    if (isSaving) return;
    // Delegates cleanly to the single route-level useBlocker dialog when dirty.
    navigate('/invoices');
  }, [isSaving, navigate]);

  // Scoped keyboard shortcuts (F2 Save, Ctrl+Enter Open Completion Confirm, Esc safe cancel, Alt+C, Alt+I)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (navGuard.isBlocked || showQuickCustomer || showQuickItem || completion.isOpen) return;

      if (e.key === 'F2') {
        if (e.repeat) return;
        e.preventDefault();
        void handleSave();
      } else if (e.key === 'Enter' && e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (e.repeat || !completion.availability.enabled) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'TEXTAREA') return;
        e.preventDefault();
        completion.openCompletion();
      } else if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'SELECT') return;
        handleSafeCancel();
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        customerSearchRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        itemSearchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    completion,
    handleSafeCancel,
    handleSave,
    navGuard.isBlocked,
    showQuickCustomer,
    showQuickItem,
  ]);

  const handleLineEnter = (
    e: React.KeyboardEvent<HTMLInputElement>,
    lineId: string,
    field: 'qty' | 'rate' | 'discount'
  ) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const idx = lines.findIndex((l) => l.lineId === lineId);
      const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < lines.length) {
        const attr = field === 'qty' ? 'data-line-qty' : field === 'rate' ? 'data-line-rate' : 'data-line-disc';
        const target = document.querySelector<HTMLInputElement>(
          `[${attr}="${lines[nextIdx].lineId}"]`
        );
        if (target && !target.disabled) {
          e.preventDefault();
          target.focus();
          target.select();
        }
      }
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (field === 'qty') {
      document.querySelector<HTMLInputElement>(`[data-line-rate="${lineId}"]`)?.focus();
    } else if (field === 'rate') {
      const discEl = document.querySelector<HTMLInputElement>(`[data-line-disc="${lineId}"]`);
      if (discEl && !discEl.disabled) discEl.focus();
      else itemSearchRef.current?.focus();
    } else {
      itemSearchRef.current?.focus();
    }
  };

  if (isLoading) return <LoadingState message="Loading invoice editor..." />;
  if (loadError && !config) return <ErrorState message={loadError} onRetry={() => void loadInitial()} />;
  if (loadError && persistedDoc && persistedDoc.status !== 'draft') {
    return (
      <div className="space-y-4">
        <ErrorState message={loadError} />
        <Link to="/invoices" className="text-sm text-[var(--bm-primary)] hover:underline">
          ← Back to Saved Drafts
        </Link>
      </div>
    );
  }

  const permittedTaxModes = config?.taxConfig.permittedTaxModes || ['non_gst'];
  const permittedGstRates = config?.taxConfig.permittedGstRates || [];
  const indiaStates = config?.indiaStates || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={persistedDoc ? 'Edit Invoice Draft' : 'New Invoice'}
        subtitle={
          persistedDoc
            ? `DRAFT (Number Not Assigned) • Revision ${persistedDoc.revision}`
            : 'DRAFT (Number Not Assigned) • Explicit save only'
        }
        actions={
          <>
            <StatusBadge label={isDirty ? 'Unsaved Changes' : 'Draft'} tone={isDirty ? 'warning' : 'info'} />
            <Button variant="outline" size="sm" disabled={isSaving} onClick={handleSafeCancel}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isLoading={isSaving}
              onClick={() => void handleSave()}
            >
              Save Draft
            </Button>
            <Button
              size="sm"
              isLoading={isSaving}
              onClick={() => void handleSave({ previewAfter: true })}
            >
              Save &amp; Preview
            </Button>
            <Button
              size="sm"
              variant={completion.availability.enabled ? 'primary' : 'outline'}
              disabled={!completion.availability.enabled || isSaving || completion.isCompleting}
              title={completion.availability.reason || 'Open completion confirmation (Ctrl+Enter)'}
              onClick={completion.openCompletion}
            >
              Complete Invoice
            </Button>
          </>
        }
      />
      {!completion.availability.enabled && completion.availability.reason && (
        <p className="text-xs text-[var(--bm-warning-text)] bg-[var(--bm-warning-soft)] rounded-lg px-3 py-2">
          <strong>Complete Invoice unavailable:</strong> {completion.availability.reason}
        </p>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2"
        >
          <span>{saveError}</span>
          {saveErrorCode === 'REVISION_CONFLICT' && (
            <Button size="sm" variant="outline" onClick={() => void loadInitial()}>
              Reload Latest
            </Button>
          )}
          {saveErrorCode === 'AMBIGUOUS_CREATE_MODIFIED' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                createIdempotencyKeyRef.current = createClientKey();
                ambiguousCreateFingerprintRef.current = null;
                setSaveError(null);
                setSaveErrorCode(null);
              }}
            >
              Start New Draft Save
            </Button>
          )}
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-2.5 text-sm"
        >
          {saveNotice}
        </div>
      )}

      {/* Customer + Invoice / Tax Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Customer section */}
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--bm-text)]">Customer / Bill To</h2>
            {customerId && (
              <button
                type="button"
                onClick={() => setCustomerId(null)}
                className="text-xs text-[var(--bm-text-muted)] hover:text-[var(--bm-text)] underline"
              >
                Unlink master (keep values)
              </button>
            )}
          </div>

          <CustomerSearch
            inputRef={customerSearchRef}
            onSelectCustomer={applySelectedCustomer}
            onQuickCreate={(seed) => {
              setQuickCustomerSeed(seed);
              setShowQuickCustomer(true);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="sm:col-span-2">
              <label htmlFor="inv-cust-name" className={LABEL_CLASS}>
                Customer / Business Name
              </label>
              <input
                id="inv-cust-name"
                type="text"
                value={customer.name}
                onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))}
                placeholder="Walk-in or one-time buyer name"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="inv-cust-phone" className={LABEL_CLASS}>
                Phone
              </label>
              <input
                id="inv-cust-phone"
                type="tel"
                value={customer.phone}
                onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="inv-cust-gstin" className={LABEL_CLASS}>
                GSTIN (Optional)
              </label>
              <input
                id="inv-cust-gstin"
                type="text"
                maxLength={15}
                value={customer.gstin}
                onChange={(e) =>
                  setCustomer((c) => ({ ...c, gstin: e.target.value.toUpperCase() }))
                }
                className={`${INPUT_CLASS} uppercase`}
              />
            </div>
            <div>
              <label htmlFor="inv-bill-city" className={LABEL_CLASS}>
                Billing City
              </label>
              <input
                id="inv-bill-city"
                type="text"
                value={customer.billingAddress.city}
                onChange={(e) =>
                  setCustomer((c) => ({
                    ...c,
                    billingAddress: { ...c.billingAddress, city: e.target.value },
                  }))
                }
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="inv-bill-line1" className={LABEL_CLASS}>
                Billing Address
              </label>
              <input
                id="inv-bill-line1"
                type="text"
                value={customer.billingAddress.line1}
                onChange={(e) =>
                  setCustomer((c) => ({
                    ...c,
                    billingAddress: { ...c.billingAddress, line1: e.target.value },
                  }))
                }
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowShipping((v) => !v)}
            className="text-xs font-medium text-[var(--bm-primary)] hover:underline"
          >
            {showShipping ? 'Hide shipping address' : '+ Add / edit shipping address'}
          </button>

          {showShipping && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[var(--bm-border)]">
              <div className="sm:col-span-2">
                <label htmlFor="inv-ship-line1" className={LABEL_CLASS}>
                  Shipping Address Line 1
                </label>
                <input
                  id="inv-ship-line1"
                  type="text"
                  value={customer.shippingAddress.line1}
                  onChange={(e) =>
                    setCustomer((c) => ({
                      ...c,
                      shippingAddress: { ...c.shippingAddress, line1: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="inv-ship-city" className={LABEL_CLASS}>
                  Shipping City
                </label>
                <input
                  id="inv-ship-city"
                  type="text"
                  value={customer.shippingAddress.city}
                  onChange={(e) =>
                    setCustomer((c) => ({
                      ...c,
                      shippingAddress: { ...c.shippingAddress, city: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="inv-ship-pin" className={LABEL_CLASS}>
                  Shipping PIN
                </label>
                <input
                  id="inv-ship-pin"
                  type="text"
                  inputMode="numeric"
                  value={customer.shippingAddress.pinCode}
                  onChange={(e) =>
                    setCustomer((c) => ({
                      ...c,
                      shippingAddress: { ...c.shippingAddress, pinCode: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}
        </section>

        {/* Invoice meta & tax settings */}
        <section className="lg:col-span-5 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Invoice &amp; Tax Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-[var(--bm-surface-muted)] px-3 py-2">
              <p className="text-[var(--bm-text-muted)]">Invoice Number</p>
              <p className="font-mono font-semibold text-[var(--bm-text)] mt-0.5">
                DRAFT — Not Assigned
              </p>
            </div>
            <div className="rounded-lg bg-[var(--bm-surface-muted)] px-3 py-2">
              <p className="text-[var(--bm-text-muted)]">Official Date</p>
              <p className="font-medium text-[var(--bm-text)] mt-0.5">
                Assigned on issuance (India time)
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="inv-tax-mode" className={LABEL_CLASS}>
              Tax Mode
            </label>
            <select
              id="inv-tax-mode"
              value={taxMode}
              onChange={(e) => {
                const next = e.target.value as TaxMode;
                setTaxMode(next);
                setLines((prev) =>
                  prev.map((l) => ({
                    ...l,
                    taxClassification: next === 'gst' ? 'taxable' : 'non_gst',
                    gstRate: next === 'gst' ? (l.gstRate || defaultGstRate) : '',
                    priceIncludesGst: next === 'gst' ? l.priceIncludesGst : false,
                  }))
                );
              }}
              className={INPUT_CLASS}
            >
              {permittedTaxModes.map((m) => (
                <option key={m} value={m}>
                  {m === 'gst' ? 'GST Tax Invoice' : 'Non-GST Commercial Invoice'}
                </option>
              ))}
            </select>
          </div>

          {taxMode === 'gst' && (
            <div>
              <label htmlFor="inv-pos" className={LABEL_CLASS}>
                Place of Supply
              </label>
              <select
                id="inv-pos"
                value={placeOfSupplyCode}
                onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Select state / UT...</option>
                {indiaStates.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.code} — {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <p className="text-[11px] text-[var(--bm-text-muted)]">
            Template and issuer registration are controlled by your administrator.
          </p>
        </section>
      </div>

      {/* Item Search & Line Entry */}
      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--bm-text)]">
              Invoice Lines ({lines.length})
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addManualLine('')}
            >
              <PlusIcon className="w-4 h-4" />
              Add Manual Line
            </Button>
          </div>
          <CatalogItemSearch
            inputRef={itemSearchRef}
            onSelectItem={addLineFromCatalogItem}
            onAddManual={addManualLine}
            onQuickCreate={(seed) => {
              setQuickItemSeed(seed);
              setShowQuickItem(true);
            }}
          />
        </div>

        {lines.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--bm-text-muted)]">
            Search your catalog above or click <strong>Add Manual Line</strong> to start adding items.
          </div>
        ) : (
          <>
            {/* Desktop editable billing table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-8">#</th>
                    <th className="px-3 py-2.5 min-w-[210px]">Item / Service</th>
                    <th className="px-2 py-2.5 w-24">Qty</th>
                    <th className="px-2 py-2.5 w-24">Unit</th>
                    <th className="px-2 py-2.5 w-28">Rate (₹)</th>
                    <th className="px-2 py-2.5 w-36">Discount</th>
                    {taxMode === 'gst' && <th className="px-2 py-2.5 w-28">GST %</th>}
                    <th className="px-3 py-2.5 w-28 text-right">Line Total</th>
                    <th className="px-2 py-2.5 w-16" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {lines.map((line, idx) => {
                    const calc = calcLinesById.get(line.lineId);
                    const isExpanded = expandedLines.has(line.lineId);
                    return (
                      <React.Fragment key={line.lineId}>
                        <tr className="align-top">
                          <td className="px-3 py-2.5 font-mono text-[var(--bm-text-muted)]">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              aria-label={`Line ${idx + 1} name`}
                              value={line.name}
                              onChange={(e) => updateLine(line.lineId, { name: e.target.value })}
                              placeholder="Item or service name"
                              className={INPUT_CLASS}
                            />
                            <button
                              type="button"
                              onClick={() => toggleExpandLine(line.lineId)}
                              className="mt-1 text-[11px] text-[var(--bm-primary)] hover:underline"
                            >
                              {isExpanded ? 'Hide details' : 'Details / HSN / Incl. GST'}
                            </button>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              data-line-qty={line.lineId}
                              aria-label={`Line ${idx + 1} quantity`}
                              value={line.quantity}
                              onChange={(e) => updateLine(line.lineId, { quantity: e.target.value })}
                              onKeyDown={(e) => handleLineEnter(e, line.lineId, 'qty')}
                              className={`${INPUT_CLASS} text-right font-mono`}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              list="inv-common-units"
                              aria-label={`Line ${idx + 1} unit`}
                              value={line.unit}
                              onChange={(e) => updateLine(line.lineId, { unit: e.target.value })}
                              className={INPUT_CLASS}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              data-line-rate={line.lineId}
                              aria-label={`Line ${idx + 1} rate`}
                              value={line.unitRate}
                              onChange={(e) => updateLine(line.lineId, { unitRate: e.target.value })}
                              onKeyDown={(e) => handleLineEnter(e, line.lineId, 'rate')}
                              className={`${INPUT_CLASS} text-right font-mono`}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex gap-1">
                              <select
                                aria-label={`Line ${idx + 1} discount type`}
                                value={line.discountType}
                                onChange={(e) =>
                                  updateLine(line.lineId, {
                                    discountType: e.target.value as DiscountType,
                                    discountValue: e.target.value === 'none' ? '' : line.discountValue,
                                  })
                                }
                                className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-1.5 py-1.5 text-xs text-[var(--bm-text)] w-14"
                              >
                                <option value="none">None</option>
                                <option value="percentage">%</option>
                                <option value="fixed">₹</option>
                              </select>
                              <input
                                type="text"
                                inputMode="decimal"
                                data-line-disc={line.lineId}
                                disabled={line.discountType === 'none'}
                                aria-label={`Line ${idx + 1} discount value`}
                                value={line.discountValue}
                                onChange={(e) =>
                                  updateLine(line.lineId, { discountValue: e.target.value })
                                }
                                onKeyDown={(e) => handleLineEnter(e, line.lineId, 'discount')}
                                placeholder="0"
                                className={`${INPUT_CLASS} text-right font-mono disabled:opacity-40`}
                              />
                            </div>
                          </td>
                          {taxMode === 'gst' && (
                            <td className="px-2 py-2">
                              <select
                                aria-label={`Line ${idx + 1} GST rate`}
                                value={line.gstRate}
                                onChange={(e) => updateLine(line.lineId, { gstRate: e.target.value })}
                                className={INPUT_CLASS}
                              >
                                <option value="">Select</option>
                                {(permittedGstRates.length > 0
                                  ? permittedGstRates
                                  : ['0', '5', '12', '18', '28']
                                ).map((r) => (
                                  <option key={r} value={r}>
                                    {r}%
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--bm-text)] whitespace-nowrap">
                            {calc ? formatPaiseINR(calc.lineTotalPaise) : '—'}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              aria-label={`Remove line ${idx + 1}`}
                              onClick={() => removeLine(line.lineId)}
                              className="p-1.5 rounded-lg text-[var(--bm-danger-text)] hover:bg-[var(--bm-danger-soft)]"
                            >
                              <CloseIcon className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-[var(--bm-surface-muted)]/40">
                            <td />
                            <td colSpan={taxMode === 'gst' ? 8 : 7} className="px-3 py-3">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2">
                                  <label className={LABEL_CLASS}>Extended Description</label>
                                  <textarea
                                    rows={2}
                                    value={line.description}
                                    onChange={(e) =>
                                      updateLine(line.lineId, { description: e.target.value })
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <div>
                                    <label className={LABEL_CLASS}>HSN / SAC</label>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={line.hsnSacCode}
                                      onChange={(e) =>
                                        updateLine(line.lineId, { hsnSacCode: e.target.value })
                                      }
                                      className={INPUT_CLASS}
                                    />
                                  </div>
                                  {taxMode === 'gst' && (
                                    <label className="inline-flex items-center gap-2 text-xs text-[var(--bm-text-secondary)] cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={line.priceIncludesGst}
                                        onChange={(e) =>
                                          updateLine(line.lineId, {
                                            priceIncludesGst: e.target.checked,
                                          })
                                        }
                                        className="rounded accent-[var(--bm-primary)]"
                                      />
                                      Rate includes GST
                                    </label>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile editable item cards (same state & calculation contract!) */}
            <div className="lg:hidden divide-y divide-[var(--bm-border)]">
              {lines.map((line, idx) => {
                const calc = calcLinesById.get(line.lineId);
                const isExpanded = expandedLines.has(line.lineId);
                return (
                  <div key={line.lineId} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-[var(--bm-text-muted)]">
                        Line #{idx + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove line ${idx + 1}`}
                        onClick={() => removeLine(line.lineId)}
                        className="text-xs text-[var(--bm-danger-text)] font-medium"
                      >
                        Remove
                      </button>
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Item / Service Name</label>
                      <input
                        type="text"
                        value={line.name}
                        onChange={(e) => updateLine(line.lineId, { name: e.target.value })}
                        placeholder="Item name"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={LABEL_CLASS}>Qty</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={line.quantity}
                          onChange={(e) => updateLine(line.lineId, { quantity: e.target.value })}
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Unit</label>
                        <input
                          type="text"
                          list="inv-common-units"
                          value={line.unit}
                          onChange={(e) => updateLine(line.lineId, { unit: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Rate (₹)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={line.unitRate}
                          onChange={(e) => updateLine(line.lineId, { unitRate: e.target.value })}
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                      {taxMode === 'gst' && (
                        <div>
                          <label className={LABEL_CLASS}>GST %</label>
                          <select
                            value={line.gstRate}
                            onChange={(e) => updateLine(line.lineId, { gstRate: e.target.value })}
                            className={INPUT_CLASS}
                          >
                            <option value="">Select</option>
                            {(permittedGstRates.length > 0
                              ? permittedGstRates
                              : ['0', '5', '12', '18', '28']
                            ).map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2 items-end">
                      <div className="w-24">
                        <label className={LABEL_CLASS}>Discount</label>
                        <select
                          value={line.discountType}
                          onChange={(e) =>
                            updateLine(line.lineId, {
                              discountType: e.target.value as DiscountType,
                              discountValue: e.target.value === 'none' ? '' : line.discountValue,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="none">None</option>
                          <option value="percentage">%</option>
                          <option value="fixed">₹</option>
                        </select>
                      </div>
                      <div className="flex-1">
                        <label className={LABEL_CLASS}>Value</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={line.discountType === 'none'}
                          value={line.discountValue}
                          onChange={(e) => updateLine(line.lineId, { discountValue: e.target.value })}
                          className={`${INPUT_CLASS} font-mono disabled:opacity-40`}
                        />
                      </div>
                      <div className="text-right shrink-0 pb-1.5">
                        <p className="text-[11px] text-[var(--bm-text-muted)]">Total</p>
                        <p className="font-mono font-bold text-sm text-[var(--bm-text)]">
                          {calc ? formatPaiseINR(calc.lineTotalPaise) : '—'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleExpandLine(line.lineId)}
                      className="text-xs font-medium text-[var(--bm-primary)] hover:underline"
                    >
                      {isExpanded ? 'Hide optional details' : 'Expand description / HSN / GST basis'}
                    </button>
                    {isExpanded && (
                      <div className="space-y-2 pt-2 border-t border-[var(--bm-border)]">
                        <textarea
                          rows={2}
                          placeholder="Extended description..."
                          value={line.description}
                          onChange={(e) => updateLine(line.lineId, { description: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="HSN / SAC code"
                          value={line.hsnSacCode}
                          onChange={(e) => updateLine(line.lineId, { hsnSacCode: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        {taxMode === 'gst' && (
                          <label className="inline-flex items-center gap-2 text-xs text-[var(--bm-text-secondary)]">
                            <input
                              type="checkbox"
                              checked={line.priceIncludesGst}
                              onChange={(e) =>
                                updateLine(line.lineId, { priceIncludesGst: e.target.checked })
                              }
                              className="rounded accent-[var(--bm-primary)]"
                            />
                            Rate includes GST
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <datalist id="inv-common-units">
        {UNIT_SUGGESTIONS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      {/* Notes/Terms + Financial Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <div>
            <label htmlFor="inv-notes" className={LABEL_CLASS}>
              Notes (Optional)
            </label>
            <textarea
              id="inv-notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="inv-terms" className={LABEL_CLASS}>
              Terms &amp; Conditions (Optional)
            </label>
            <textarea
              id="inv-terms"
              rows={3}
              maxLength={2000}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <p className="text-[11px] text-[var(--bm-text-muted)]">
            Shortcuts: <kbd className="px-1 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">F2</kbd> Save Draft &bull;{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">Alt+C</kbd> Customer &bull;{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">Alt+I</kbd> Item &bull;{' '}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">Esc</kbd> Cancel
          </p>
        </section>

        <div className="lg:col-span-5 space-y-4">
          <InvoiceTotalsCard
            totals={totals}
            taxMode={taxMode}
            isCalculating={isCalculating}
            isStale={isCalcStale}
            calcError={calcError}
          />
          <InvoiceIssueConfirmation
            realIssuanceEnabled={completion.availability.enabled}
            templateAssigned={Boolean(config?.capabilities.invoiceTemplateAssigned)}
          />
        </div>
      </div>

      <DocumentCompletionDialog
        open={completion.isOpen}
        docType="invoice"
        sandboxMode={completion.availability.sandboxMode}
        needsSaveConsent={completion.needsSaveConsent}
        isPreparing={completion.isPreparing}
        isCompleting={completion.isCompleting}
        intentAccepted={completion.intentAccepted}
        review={completion.review}
        error={completion.error}
        onSaveAndReview={() => void completion.saveAndReview()}
        onConfirmComplete={() => void completion.confirmComplete()}
        onClose={completion.close}
      />

      <QuickCreateCustomerDialog
        open={showQuickCustomer}
        initialName={quickCustomerSeed}
        onClose={() => setShowQuickCustomer(false)}
        onCreated={applySelectedCustomer}
      />

      <QuickCreateItemDialog
        open={showQuickItem}
        initialName={quickItemSeed}
        taxMode={taxMode}
        permittedGstRates={permittedGstRates}
        onClose={() => setShowQuickItem(false)}
        onCreated={addLineFromCatalogItem}
      />

      <UnsavedChangesDialog {...navGuard.dialogProps} />
    </div>
  );
};
