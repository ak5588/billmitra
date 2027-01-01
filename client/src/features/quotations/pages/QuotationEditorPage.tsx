import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UNIT_SUGGESTIONS } from '../../../constants/master';
import { ApiError } from '../../../services/api';
import type { CustomerDTO } from '../../customers/types';
import type { ItemDTO } from '../../items/types';
import {
  invoiceDraftService,
  type LineRequestPayload,
} from '../../invoice-drafts/services/invoiceDraftService';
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
} from '../../invoice-drafts/types';
import { CustomerSearch } from '../../invoice-drafts/components/CustomerSearch';
import { CatalogItemSearch } from '../../invoice-drafts/components/CatalogItemSearch';
import { QuickCreateCustomerDialog } from '../../invoice-drafts/components/QuickCreateCustomerDialog';
import { QuickCreateItemDialog } from '../../invoice-drafts/components/QuickCreateItemDialog';
import { InvoiceTotalsCard } from '../../invoice-drafts/components/InvoiceTotalsCard';
import {
  DocumentCompletionDialog,
  useDocumentCompletion,
} from '../../document-completion';
import { Button } from '../../../components/ui/Button';
import { UnsavedChangesDialog } from '../../../components/ui/UnsavedChangesDialog';
import { useUnsavedNavigationGuard } from '../../../hooks/useUnsavedNavigationGuard';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { CloseIcon, PlusIcon } from '../../../components/ui/Icons';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-2.5 py-1.5 text-sm text-[var(--bm-text)]';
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

function hydrateLine(dto: DocumentLineDTO): InvoiceLineForm {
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

export const QuotationEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id;

  const [config, setConfig] = useState<InvoiceEditorConfigDTO | null>(null);
  const [persistedDoc, setPersistedDoc] = useState<DocumentDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [taxMode, setTaxMode] = useState<TaxMode>('non_gst');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customer, setCustomer] = useState<DocumentPartySnapshot>({
    ...EMPTY_PARTY,
    billingAddress: { ...EMPTY_PARTY.billingAddress },
    shippingAddress: { ...EMPTY_PARTY.shippingAddress },
  });
  const [validityDate, setValidityDate] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [deliveryLeadTime, setDeliveryLeadTime] = useState('');
  const [lines, setLines] = useState<InvoiceLineForm[]>([]);
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [savedSnapshot, setSavedSnapshot] = useState('');

  const [calcLinesById, setCalcLinesById] = useState<Map<string, DocumentLineDTO>>(new Map());
  const [totals, setTotals] = useState<DocumentTotalsDTO | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isCalcStale, setIsCalcStale] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveErrorCode, setSaveErrorCode] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [quickCustSeed, setQuickCustSeed] = useState('');
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [quickItemSeed, setQuickItemSeed] = useState('');

  const createKeyRef = useRef(createClientKey());
  const ambiguousCreateFingerprintRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const latestSnapshotRef = useRef('');
  const calcSeqRef = useRef(0);
  const calcAbortRef = useRef<AbortController | null>(null);
  const customerSearchRef = useRef<HTMLInputElement | null>(null);
  const itemSearchRef = useRef<HTMLInputElement | null>(null);
  const lastAddedLineRef = useRef<string | null>(null);
  const pendingFocusLineRef = useRef<string | null>(null);
  const navBypassRef = useRef<(to: string, opts?: { replace?: boolean }) => void>(navigate);
  const lastSavedDocRef = useRef<DocumentDTO | null>(null);

  const snapshotString = useMemo(
    () =>
      JSON.stringify({
        taxMode,
        placeOfSupplyCode,
        customerId,
        customer,
        validityDate,
        referenceNumber,
        deliveryLeadTime,
        lines,
        terms,
        notes,
      }),
    [taxMode, placeOfSupplyCode, customerId, customer, validityDate, referenceNumber, deliveryLeadTime, lines, terms, notes]
  );

  useEffect(() => {
    latestSnapshotRef.current = snapshotString;
  }, [snapshotString]);

  const isDirty = savedSnapshot !== '' && snapshotString !== savedSnapshot;

  const hydrate = useCallback((doc: DocumentDTO) => {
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
    const td = (doc.typeDetails || {}) as Record<string, unknown>;
    const vd = typeof td.validityDate === 'string' ? td.validityDate : '';
    const ref = typeof td.referenceNumber === 'string' ? td.referenceNumber : '';
    const lead = typeof td.deliveryLeadTime === 'string' ? td.deliveryLeadTime : '';
    setValidityDate(vd);
    setReferenceNumber(ref);
    setDeliveryLeadTime(lead);
    const nextLines = (doc.lines || []).map(hydrateLine);
    setLines(nextLines);
    setTerms(doc.terms || '');
    setNotes(doc.notes || '');
    setTotals(doc.totals);
    setCalcLinesById(new Map((doc.lines || []).map((l) => [l.lineId, l])));
    setIsCalcStale(false);
    setCalcError(null);
    setSavedSnapshot(
      JSON.stringify({
        taxMode: doc.taxContext.taxMode,
        placeOfSupplyCode: doc.taxContext.placeOfSupplyCode || '',
        customerId: doc.customerId,
        customer: party,
        validityDate: vd,
        referenceNumber: ref,
        deliveryLeadTime: lead,
        lines: nextLines,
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
        const cfg = await invoiceDraftService.getConfig(signal, 'quotation');
        if (signal?.aborted) return;
        setConfig(cfg);

        if (id) {
          const res = await invoiceDraftService.getById(id, signal, 'quotation');
          if (signal?.aborted) return;
          hydrate(res.document);
        } else {
          const initialTax = cfg.taxConfig.defaultTaxMode;
          const initialPos = cfg.taxConfig.registrationStateCode || '';
          const initialTerms = cfg.defaults?.terms || '';
          const initialNotes = cfg.defaults?.notes || '';
          const emptyParty: DocumentPartySnapshot = {
            ...EMPTY_PARTY,
            billingAddress: { ...EMPTY_PARTY.billingAddress },
            shippingAddress: { ...EMPTY_PARTY.shippingAddress },
          };
          setTaxMode(initialTax);
          setPlaceOfSupplyCode(initialPos);
          setTerms(initialTerms);
          setNotes(initialNotes);
          setSavedSnapshot(
            JSON.stringify({
              taxMode: initialTax,
              placeOfSupplyCode: initialPos,
              customerId: null,
              customer: emptyParty,
              validityDate: '',
              referenceNumber: '',
              deliveryLeadTime: '',
              lines: [],
              terms: initialTerms,
              notes: initialNotes,
            })
          );
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load quotation editor.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [hydrate, id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadInitial(controller.signal);
    return () => controller.abort();
  }, [loadInitial]);

  useEffect(() => {
    const addedId = lastAddedLineRef.current;
    if (!addedId) return;
    lastAddedLineRef.current = null;
    document.querySelector<HTMLInputElement>(`[data-q-qty="${addedId}"]`)?.focus();
  }, [lines]);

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
      if (id) return;
    }
    const parsed = JSON.parse(calcSignature) as {
      taxMode: TaxMode;
      placeOfSupplyCode: string;
      lineInputs: LineRequestPayload[];
    };
    calcAbortRef.current?.abort();
    if (parsed.lineInputs.length === 0) {
      setTotals(null);
      setCalcLinesById(new Map());
      setIsCalcStale(false);
      setCalcError(null);
      setIsCalculating(false);
      return;
    }
    setIsCalcStale(true);
    const seq = ++calcSeqRef.current;
    const t = window.setTimeout(async () => {
      const controller = new AbortController();
      calcAbortRef.current = controller;
      setIsCalculating(true);
      setCalcError(null);
      try {
        const res = await invoiceDraftService.calculate(
          { type: 'quotation', taxMode: parsed.taxMode, placeOfSupplyCode: parsed.placeOfSupplyCode, lines: parsed.lineInputs },
          controller.signal
        );
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setTotals(res.totals);
        setCalcLinesById(new Map(res.lines.map((l) => [l.lineId, l])));
        setIsCalcStale(false);
      } catch (err) {
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setCalcError(err instanceof Error ? err.message : 'Estimated calculation failed.');
        setIsCalcStale(true);
      } finally {
        if (!controller.signal.aborted && seq === calcSeqRef.current) setIsCalculating(false);
      }
    }, 320);
    return () => window.clearTimeout(t);
  }, [calcSignature, config, id, isLoading]);

  useEffect(() => () => calcAbortRef.current?.abort(), []);

  const defaultGstRate = useMemo(() => {
    const rates = config?.taxConfig.permittedGstRates || [];
    return rates.includes('18') ? '18' : rates[0] || '';
  }, [config]);

  const applyCustomer = (c: CustomerDTO) => {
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
    itemSearchRef.current?.focus();
  };

  const addCatalogItem = (it: ItemDTO) => {
    const next: InvoiceLineForm = {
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
      taxClassification: taxMode === 'gst' ? (it.taxClassification ?? 'taxable') : 'non_gst',
      gstRate: taxMode === 'gst' ? (it.defaultGstRate ?? defaultGstRate) : '',
      discountType: 'none',
      discountValue: '',
    };
    lastAddedLineRef.current = next.lineId;
    setLines((prev) => [...prev, next]);
  };

  const addManualLine = (initialName = '') => {
    const next = createEmptyInvoiceLine(taxMode, defaultGstRate);
    next.name = initialName;
    lastAddedLineRef.current = next.lineId;
    setLines((prev) => [...prev, next]);
  };

  const updateLine = (lineId: string, patch: Partial<InvoiceLineForm>) =>
    setLines((prev) => prev.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));

  const removeLine = (lineId: string) =>
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.lineId === lineId);
      const next = prev.filter((l) => l.lineId !== lineId);
      if (next.length === 0) {
        pendingFocusLineRef.current = '__ITEM_SEARCH__';
      } else {
        pendingFocusLineRef.current = next[Math.min(idx, next.length - 1)].lineId;
      }
      return next;
    });

  useEffect(() => {
    const target = pendingFocusLineRef.current;
    if (!target) return;
    pendingFocusLineRef.current = null;
    if (target === '__ITEM_SEARCH__') {
      itemSearchRef.current?.focus();
    } else {
      document.querySelector<HTMLInputElement>(`[data-q-qty="${target}"]`)?.focus();
    }
  }, [lines]);

  const handleLineNav = (
    e: React.KeyboardEvent<HTMLInputElement>,
    lineId: string,
    field: 'qty' | 'rate' | 'disc'
  ) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const idx = lines.findIndex((l) => l.lineId === lineId);
      const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < lines.length) {
        const target = document.querySelector<HTMLInputElement>(
          `[data-q-${field}="${lines[nextIdx].lineId}"]`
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
      document.querySelector<HTMLInputElement>(`[data-q-rate="${lineId}"]`)?.focus();
    } else if (field === 'rate') {
      const discEl = document.querySelector<HTMLInputElement>(`[data-q-disc="${lineId}"]`);
      if (discEl && !discEl.disabled) discEl.focus();
      else itemSearchRef.current?.focus();
    } else {
      itemSearchRef.current?.focus();
    }
  };

  const handleSave = useCallback(
    async (opts?: { previewAfter?: boolean; skipRouteReplace?: boolean }): Promise<boolean> => {
      if (isSaving || submittingRef.current) return false;
      if (lines.some((l) => !l.name.trim())) {
        setSaveError('Every quotation item requires a name.');
        return false;
      }
      setSaveError(null);
      setSaveErrorCode(null);
      setSaveNotice(null);
      submittingRef.current = true;
      setIsSaving(true);
      const snapAtStart = latestSnapshotRef.current;

      const payload = {
        taxMode,
        placeOfSupplyCode,
        customerId,
        customerSnapshot: customer,
        lines: lines.map((l) => toLinePayload(l, taxMode)),
        typeDetails: { validityDate, referenceNumber, deliveryLeadTime },
        terms,
        notes,
      };
      const payloadFingerprint = JSON.stringify(payload);

      if (
        !persistedDoc &&
        ambiguousCreateFingerprintRef.current !== null &&
        ambiguousCreateFingerprintRef.current !== payloadFingerprint
      ) {
        setSaveErrorCode('AMBIGUOUS_CREATE_MODIFIED');
        setSaveError(
          'Your previous save attempt had an unclear network outcome and you edited the quotation afterwards. Check Saved Quotations before retrying, or click "Start New Draft Save".'
        );
        submittingRef.current = false;
        setIsSaving(false);
        return false;
      }

      try {
        const res = !persistedDoc
          ? await invoiceDraftService.createDraft(payload, createKeyRef.current, 'quotation')
          : await invoiceDraftService.updateDraft(
              persistedDoc.id,
              persistedDoc.revision,
              payload,
              'quotation'
            );

        ambiguousCreateFingerprintRef.current = null;
        lastSavedDocRef.current = res.document;
        const editedDuringSave = latestSnapshotRef.current !== snapAtStart;
        if (editedDuringSave) {
          const s = res.document;
          const party: DocumentPartySnapshot = {
            ...EMPTY_PARTY,
            ...s.customerSnapshot,
            billingAddress: { ...EMPTY_PARTY.billingAddress, ...s.customerSnapshot?.billingAddress },
            shippingAddress: { ...EMPTY_PARTY.shippingAddress, ...s.customerSnapshot?.shippingAddress },
          };
          const td = (s.typeDetails || {}) as Record<string, unknown>;
          setPersistedDoc(s);
          setSavedSnapshot(
            JSON.stringify({
              taxMode: s.taxContext.taxMode,
              placeOfSupplyCode: s.taxContext.placeOfSupplyCode || '',
              customerId: s.customerId,
              customer: party,
              validityDate: typeof td.validityDate === 'string' ? td.validityDate : '',
              referenceNumber: typeof td.referenceNumber === 'string' ? td.referenceNumber : '',
              deliveryLeadTime: typeof td.deliveryLeadTime === 'string' ? td.deliveryLeadTime : '',
              lines: (s.lines || []).map(hydrateLine),
              terms: s.terms || '',
              notes: s.notes || '',
            })
          );
          setSaveNotice(`Quotation draft saved (rev ${s.revision}). Newer unsaved edits preserved.`);
          if (isNew && !opts?.skipRouteReplace) {
            navBypassRef.current(`/quotations/${s.id}/edit`, { replace: true });
          }
          return true;
        }
        hydrate(res.document);
        setSaveNotice(`Quotation draft saved (rev ${res.document.revision}). No number assigned.`);
        if (opts?.previewAfter) {
          navBypassRef.current(`/quotations/${res.document.id}/preview?rev=${res.document.revision}`);
          return true;
        }
        if (isNew && !opts?.skipRouteReplace) {
          navBypassRef.current(`/quotations/${res.document.id}/edit`, { replace: true });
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
          setSaveError(err instanceof Error ? err.message : 'Save failed.');
        }
        return false;
      } finally {
        submittingRef.current = false;
        setIsSaving(false);
      }
    },
    [customer, customerId, deliveryLeadTime, hydrate, isNew, isSaving, lines, notes, persistedDoc, placeOfSupplyCode, referenceNumber, taxMode, terms, validityDate]
  );

  const navGuard = useUnsavedNavigationGuard({
    isDirty,
    isSaving,
    documentLabel: 'Quotation Draft',
    onSave: () => handleSave({ skipRouteReplace: true }),
  });
  navBypassRef.current = navGuard.navigateBypassingGuard;

  const completion = useDocumentCompletion({
    docType: 'quotation',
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
      navBypassRef.current(`/documents/history/${issuedDoc.id}?type=quotation&completed=1`, {
        replace: true,
      });
    },
    onPending: (_docId, msg) => setSaveError(msg),
  });

  const handleSafeCancel = useCallback(() => {
    if (isSaving) return;
    navigate('/quotations');
  }, [isSaving, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || navGuard.isBlocked || showQuickCustomer || showQuickItem || completion.isOpen) return;
      if (e.key === 'F2' && !e.repeat) {
        e.preventDefault();
        void handleSave();
      } else if (e.key === 'Enter' && e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (e.repeat || !completion.availability.enabled) return;
        if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
        e.preventDefault();
        completion.openCompletion();
      } else if (e.key === 'Escape' && (e.target as HTMLElement)?.tagName !== 'SELECT') {
        handleSafeCancel();
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        customerSearchRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        itemSearchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [completion, handleSafeCancel, handleSave, navGuard.isBlocked, showQuickCustomer, showQuickItem]);

  if (isLoading) return <LoadingState message="Loading quotation editor..." />;
  if (loadError && !config) return <ErrorState message={loadError} onRetry={() => void loadInitial()} />;

  const permittedTaxModes = config?.taxConfig.permittedTaxModes || ['non_gst'];
  const permittedGstRates = config?.taxConfig.permittedGstRates || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={persistedDoc ? 'Edit Quotation Draft' : 'New Quotation'}
        subtitle={
          persistedDoc
            ? `Quotation Draft (Unnumbered) • Revision ${persistedDoc.revision}`
            : 'Quotation Draft (Unnumbered) • Estimated pricing proposal'
        }
        actions={
          <>
            <StatusBadge label={isDirty ? 'Unsaved Changes' : 'Quotation Draft'} tone={isDirty ? 'warning' : 'info'} />
            <Button variant="outline" size="sm" disabled={isSaving} onClick={handleSafeCancel}>Cancel</Button>
            <Button variant="secondary" size="sm" isLoading={isSaving} onClick={() => void handleSave()}>Save Draft</Button>
            <Button size="sm" isLoading={isSaving} onClick={() => void handleSave({ previewAfter: true })}>Save &amp; Preview</Button>
            <Button
              size="sm"
              variant={completion.availability.enabled ? 'primary' : 'outline'}
              disabled={!completion.availability.enabled || isSaving || completion.isCompleting}
              title={completion.availability.reason || 'Open completion confirmation (Ctrl+Enter)'}
              onClick={completion.openCompletion}
            >
              Complete Quotation
            </Button>
          </>
        }
      />
      {!completion.availability.enabled && completion.availability.reason && (
        <p className="text-xs text-[var(--bm-warning-text)] bg-[var(--bm-warning-soft)] rounded-lg px-3 py-2">
          <strong>Complete Quotation unavailable:</strong> {completion.availability.reason}
        </p>
      )}

      {saveError && (
        <div role="alert" className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{saveError}</span>
          {saveErrorCode === 'REVISION_CONFLICT' && (
            <Button size="sm" variant="outline" onClick={() => void loadInitial()}>Reload Latest</Button>
          )}
          {saveErrorCode === 'AMBIGUOUS_CREATE_MODIFIED' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                createKeyRef.current = createClientKey();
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
      {saveNotice && <div role="status" className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-2.5 text-sm">{saveNotice}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Customer Information</h2>
          <CustomerSearch
            inputRef={customerSearchRef}
            onSelectCustomer={applyCustomer}
            onQuickCreate={(seed) => { setQuickCustSeed(seed); setShowQuickCustomer(true); }}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="sm:col-span-2">
              <label htmlFor="qt-cust-name" className={LABEL_CLASS}>Customer / Company Name</label>
              <input id="qt-cust-name" type="text" value={customer.name} onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="qt-cust-phone" className={LABEL_CLASS}>Phone</label>
              <input id="qt-cust-phone" type="tel" value={customer.phone} onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="qt-cust-gstin" className={LABEL_CLASS}>GSTIN (Optional)</label>
              <input id="qt-cust-gstin" type="text" maxLength={15} value={customer.gstin} onChange={(e) => setCustomer((c) => ({ ...c, gstin: e.target.value.toUpperCase() }))} className={`${INPUT_CLASS} uppercase`} />
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Proposal &amp; Tax Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="qt-validity" className={LABEL_CLASS}>Validity Date</label>
              <input id="qt-validity" type="date" value={validityDate} onChange={(e) => setValidityDate(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="qt-ref" className={LABEL_CLASS}>RFQ / Enquiry Ref</label>
              <input id="qt-ref" type="text" maxLength={80} value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="qt-lead" className={LABEL_CLASS}>Delivery Lead Time</label>
              <input id="qt-lead" type="text" maxLength={80} placeholder="e.g. 2–3 weeks from PO" value={deliveryLeadTime} onChange={(e) => setDeliveryLeadTime(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div>
            <label htmlFor="qt-tax-mode" className={LABEL_CLASS}>Estimated Pricing Mode</label>
            <select id="qt-tax-mode" value={taxMode} onChange={(e) => {
              const next = e.target.value as TaxMode;
              setTaxMode(next);
              setLines((prev) => prev.map((l) => ({
                ...l,
                taxClassification: next === 'gst' ? 'taxable' : 'non_gst',
                gstRate: next === 'gst' ? (l.gstRate || defaultGstRate) : '',
                priceIncludesGst: next === 'gst' ? l.priceIncludesGst : false,
              })));
            }} className={INPUT_CLASS}>
              {permittedTaxModes.map((m) => (
                <option key={m} value={m}>{m === 'gst' ? 'With GST Estimate' : 'Non-GST Estimate'}</option>
              ))}
            </select>
          </div>
          {taxMode === 'gst' && (
            <div>
              <label htmlFor="qt-pos" className={LABEL_CLASS}>Place of Supply</label>
              <select id="qt-pos" value={placeOfSupplyCode} onChange={(e) => setPlaceOfSupplyCode(e.target.value)} className={INPUT_CLASS}>
                <option value="">Select state / UT...</option>
                {(config?.indiaStates || []).map((st) => (
                  <option key={st.code} value={st.code}>{st.code} — {st.name}</option>
                ))}
              </select>
            </div>
          )}
        </section>
      </div>

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--bm-text)]">Quotation Items ({lines.length})</h2>
            <Button type="button" size="sm" variant="outline" onClick={() => addManualLine('')}>
              <PlusIcon className="w-4 h-4" /> Add Manual Item
            </Button>
          </div>
          <CatalogItemSearch
            inputRef={itemSearchRef}
            onSelectItem={addCatalogItem}
            onAddManual={addManualLine}
            onQuickCreate={(seed) => { setQuickItemSeed(seed); setShowQuickItem(true); }}
          />
        </div>

        {lines.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--bm-text-muted)]">Add items from your catalog or manually to prepare this quotation.</div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-8">#</th>
                    <th className="px-3 py-2.5 min-w-[200px]">Item</th>
                    <th className="px-2 py-2.5 w-24">Qty</th>
                    <th className="px-2 py-2.5 w-24">Unit</th>
                    <th className="px-2 py-2.5 w-28">Rate (₹)</th>
                    <th className="px-2 py-2.5 w-32">Discount</th>
                    {taxMode === 'gst' && <th className="px-2 py-2.5 w-24">GST %</th>}
                    <th className="px-3 py-2.5 w-28 text-right">Amount</th>
                    <th className="px-2 py-2.5 w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {lines.map((line, idx) => {
                    const calc = calcLinesById.get(line.lineId);
                    return (
                      <tr key={line.lineId}>
                        <td className="px-3 py-2 font-mono text-[var(--bm-text-muted)]">{idx + 1}</td>
                        <td className="px-3 py-2"><input type="text" value={line.name} onChange={(e) => updateLine(line.lineId, { name: e.target.value })} className={INPUT_CLASS} /></td>
                        <td className="px-2 py-2"><input type="text" inputMode="decimal" data-q-qty={line.lineId} value={line.quantity} onKeyDown={(e) => handleLineNav(e, line.lineId, 'qty')} onChange={(e) => updateLine(line.lineId, { quantity: e.target.value })} className={`${INPUT_CLASS} text-right font-mono`} /></td>
                        <td className="px-2 py-2"><input type="text" list="qt-common-units" value={line.unit} onChange={(e) => updateLine(line.lineId, { unit: e.target.value })} className={INPUT_CLASS} /></td>
                        <td className="px-2 py-2"><input type="text" inputMode="decimal" data-q-rate={line.lineId} value={line.unitRate} onKeyDown={(e) => handleLineNav(e, line.lineId, 'rate')} onChange={(e) => updateLine(line.lineId, { unitRate: e.target.value })} className={`${INPUT_CLASS} text-right font-mono`} /></td>
                        <td className="px-2 py-2">
                          <div className="flex gap-1">
                            <select value={line.discountType} onChange={(e) => updateLine(line.lineId, { discountType: e.target.value as DiscountType, discountValue: e.target.value === 'none' ? '' : line.discountValue })} className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-1 py-1.5 text-xs w-12">
                              <option value="none">-</option><option value="percentage">%</option><option value="fixed">₹</option>
                            </select>
                            <input type="text" inputMode="decimal" data-q-disc={line.lineId} disabled={line.discountType === 'none'} value={line.discountValue} onKeyDown={(e) => handleLineNav(e, line.lineId, 'disc')} onChange={(e) => updateLine(line.lineId, { discountValue: e.target.value })} className={`${INPUT_CLASS} text-right font-mono disabled:opacity-40`} />
                          </div>
                        </td>
                        {taxMode === 'gst' && (
                          <td className="px-2 py-2">
                            <select value={line.gstRate} onChange={(e) => updateLine(line.lineId, { gstRate: e.target.value })} className={INPUT_CLASS}>
                              <option value="">Sel</option>
                              {(permittedGstRates.length > 0 ? permittedGstRates : ['0', '5', '12', '18', '28']).map((r) => (
                                <option key={r} value={r}>{r}%</option>
                              ))}
                            </select>
                          </td>
                        )}
                        <td className="px-3 py-2 text-right font-mono font-semibold whitespace-nowrap">{calc ? formatPaiseINR(calc.lineTotalPaise) : '—'}</td>
                        <td className="px-2 py-2 text-right"><button type="button" aria-label={`Remove line ${idx + 1}`} onClick={() => removeLine(line.lineId)} className="p-1.5 text-[var(--bm-danger-text)]"><CloseIcon className="w-4 h-4" /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden divide-y divide-[var(--bm-border)]">
              {lines.map((line, idx) => {
                const calc = calcLinesById.get(line.lineId);
                return (
                  <div key={line.lineId} className="p-4 space-y-3">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono text-[var(--bm-text-muted)]">Item #{idx + 1}</span>
                      <button type="button" onClick={() => removeLine(line.lineId)} className="text-[var(--bm-danger-text)] font-medium">Remove</button>
                    </div>
                    <input type="text" value={line.name} onChange={(e) => updateLine(line.lineId, { name: e.target.value })} placeholder="Item name" className={INPUT_CLASS} />
                    <div className="grid grid-cols-3 gap-2">
                      <div><label className={LABEL_CLASS}>Qty</label><input type="text" inputMode="decimal" value={line.quantity} onChange={(e) => updateLine(line.lineId, { quantity: e.target.value })} className={`${INPUT_CLASS} font-mono`} /></div>
                      <div><label className={LABEL_CLASS}>Unit</label><input type="text" list="qt-common-units" value={line.unit} onChange={(e) => updateLine(line.lineId, { unit: e.target.value })} className={INPUT_CLASS} /></div>
                      <div><label className={LABEL_CLASS}>Rate (₹)</label><input type="text" inputMode="decimal" value={line.unitRate} onChange={(e) => updateLine(line.lineId, { unitRate: e.target.value })} className={`${INPUT_CLASS} font-mono`} /></div>
                    </div>
                    <div className={`grid gap-2 ${taxMode === 'gst' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      <div>
                        <label className={LABEL_CLASS}>Discount</label>
                        <div className="flex gap-1">
                          <select value={line.discountType} onChange={(e) => updateLine(line.lineId, { discountType: e.target.value as DiscountType, discountValue: e.target.value === 'none' ? '' : line.discountValue })} className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-1.5 py-1.5 text-xs w-14">
                            <option value="none">-</option><option value="percentage">%</option><option value="fixed">₹</option>
                          </select>
                          <input type="text" inputMode="decimal" disabled={line.discountType === 'none'} value={line.discountValue} onChange={(e) => updateLine(line.lineId, { discountValue: e.target.value })} className={`${INPUT_CLASS} text-right font-mono disabled:opacity-40`} />
                        </div>
                      </div>
                      {taxMode === 'gst' && (
                        <div>
                          <label className={LABEL_CLASS}>GST %</label>
                          <select value={line.gstRate} onChange={(e) => updateLine(line.lineId, { gstRate: e.target.value })} className={INPUT_CLASS}>
                            <option value="">Sel</option>
                            {(permittedGstRates.length > 0 ? permittedGstRates : ['0', '5', '12', '18', '28']).map((r) => (
                              <option key={r} value={r}>{r}%</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between items-center pt-1">
                      <span className="text-xs text-[var(--bm-text-muted)]">Estimated line total</span>
                      <span className="font-mono font-bold text-sm">{calc ? formatPaiseINR(calc.lineTotalPaise) : '—'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <datalist id="qt-common-units">{UNIT_SUGGESTIONS.map((u) => <option key={u} value={u} />)}</datalist>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <div><label htmlFor="qt-terms" className={LABEL_CLASS}>Commercial Terms</label><textarea id="qt-terms" rows={3} maxLength={2000} value={terms} onChange={(e) => setTerms(e.target.value)} className={INPUT_CLASS} /></div>
          <div><label htmlFor="qt-notes" className={LABEL_CLASS}>Notes (Optional)</label><textarea id="qt-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={INPUT_CLASS} /></div>
        </section>
        <div className="lg:col-span-5 space-y-3">
          <InvoiceTotalsCard totals={totals} taxMode={taxMode} isCalculating={isCalculating} isStale={isCalcStale} calcError={calcError} />
          <p className="text-[11px] text-[var(--bm-text-muted)] px-1">
            Estimated commercial proposal totals only — not booked revenue, tax liability, or an issued invoice. Official quotation issuance remains server-locked. Click <strong>Save &amp; Preview</strong> to Print, Download PDF, or share via WhatsApp/Email.
          </p>
        </div>
      </div>

      <QuickCreateCustomerDialog open={showQuickCustomer} initialName={quickCustSeed} onClose={() => setShowQuickCustomer(false)} onCreated={applyCustomer} />
      <QuickCreateItemDialog open={showQuickItem} initialName={quickItemSeed} taxMode={taxMode} permittedGstRates={permittedGstRates} submitLabel="Create & Add to Quotation" onClose={() => setShowQuickItem(false)} onCreated={addCatalogItem} />
      <UnsavedChangesDialog {...navGuard.dialogProps} />
      <DocumentCompletionDialog
        open={completion.isOpen}
        docType="quotation"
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
    </div>
  );
};
