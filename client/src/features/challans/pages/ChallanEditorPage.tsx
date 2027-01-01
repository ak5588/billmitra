import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UNIT_SUGGESTIONS, type ItemType } from '../../../constants/master';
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
  formatPaiseINR,
  type ChallanMovementPurpose,
  type ChallanValuationSummaryDTO,
  type DocumentDTO,
  type DocumentLineDTO,
  type DocumentPartySnapshot,
  type InvoiceEditorConfigDTO,
} from '../../invoice-drafts/types';
import { CustomerSearch } from '../../invoice-drafts/components/CustomerSearch';
import { CatalogItemSearch } from '../../invoice-drafts/components/CatalogItemSearch';
import { QuickCreateCustomerDialog } from '../../invoice-drafts/components/QuickCreateCustomerDialog';
import { QuickCreateItemDialog } from '../../invoice-drafts/components/QuickCreateItemDialog';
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

interface ChallanLineForm {
  lineId: string;
  catalogItemId: string | null;
  itemType: ItemType;
  name: string;
  description: string;
  unit: string;
  hsnSacCode: string;
  quantity: string;
  /** Empty string means not declared (sends null). '0' means explicit zero declared value. */
  declaredUnitValue: string;
}

function createEmptyChallanLine(initialName = ''): ChallanLineForm {
  return {
    lineId: createClientKey(),
    catalogItemId: null,
    itemType: 'product',
    name: initialName,
    description: '',
    unit: 'PCS',
    hsnSacCode: '',
    quantity: '1',
    declaredUnitValue: '',
  };
}

function toChallanLinePayload(line: ChallanLineForm): LineRequestPayload {
  const decl = line.declaredUnitValue.trim();
  return {
    lineId: line.lineId,
    catalogItemId: line.catalogItemId,
    itemType: line.itemType,
    name: line.name.trim(),
    description: line.description.trim(),
    unit: line.unit.trim(),
    hsnSacCode: line.hsnSacCode.trim(),
    quantity: line.quantity.trim() || '0',
    declaredUnitValue: decl === '' ? null : decl,
  };
}

function hydrateLine(dto: DocumentLineDTO): ChallanLineForm {
  return {
    lineId: dto.lineId,
    catalogItemId: dto.catalogItemId,
    itemType: dto.itemType,
    name: dto.name,
    description: dto.description,
    unit: dto.unit,
    hsnSacCode: dto.hsnSacCode,
    quantity: dto.quantity,
    declaredUnitValue:
      dto.declaredUnitValue !== null && dto.declaredUnitValue !== undefined
        ? String(dto.declaredUnitValue)
        : '',
  };
}

function extractValuationFromTypeDetails(
  td?: Record<string, unknown>
): ChallanValuationSummaryDTO | null {
  if (!td) return null;
  const status = td.valuationStatus;
  if (status !== 'none' && status !== 'partial' && status !== 'complete') return null;
  return {
    valuationStatus: status,
    valuedLineCount: typeof td.valuedLineCount === 'number' ? td.valuedLineCount : 0,
    unvaluedLineCount: typeof td.unvaluedLineCount === 'number' ? td.unvaluedLineCount : 0,
    totalDeclaredValuePaise:
      typeof td.totalDeclaredValuePaise === 'number' ? td.totalDeclaredValuePaise : null,
  };
}

export const ChallanEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id;

  const [config, setConfig] = useState<InvoiceEditorConfigDTO | null>(null);
  const [persistedDoc, setPersistedDoc] = useState<DocumentDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customer, setCustomer] = useState<DocumentPartySnapshot>({
    ...EMPTY_PARTY,
    billingAddress: { ...EMPTY_PARTY.billingAddress },
    shippingAddress: { ...EMPTY_PARTY.shippingAddress },
  });
  const [movementPurpose, setMovementPurpose] = useState<ChallanMovementPurpose | ''>('');
  const [movementPurposeCustom, setMovementPurposeCustom] = useState('');
  const [dispatchDate, setDispatchDate] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [transportReference, setTransportReference] = useState('');
  const [lines, setLines] = useState<ChallanLineForm[]>([]);
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [savedSnapshot, setSavedSnapshot] = useState('');

  const [calcLinesById, setCalcLinesById] = useState<Map<string, DocumentLineDTO>>(new Map());
  const [valuationSummary, setValuationSummary] = useState<ChallanValuationSummaryDTO | null>(null);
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
        customerId,
        customer,
        movementPurpose,
        movementPurposeCustom,
        dispatchDate,
        referenceNumber,
        transporterName,
        vehicleNumber,
        transportReference,
        lines,
        terms,
        notes,
      }),
    [
      customerId,
      customer,
      movementPurpose,
      movementPurposeCustom,
      dispatchDate,
      referenceNumber,
      transporterName,
      vehicleNumber,
      transportReference,
      lines,
      terms,
      notes,
    ]
  );

  useEffect(() => {
    latestSnapshotRef.current = snapshotString;
  }, [snapshotString]);

  const isDirty = savedSnapshot !== '' && snapshotString !== savedSnapshot;

  const hydrate = useCallback((doc: DocumentDTO) => {
    setPersistedDoc(doc);
    setCustomerId(doc.customerId);
    const party: DocumentPartySnapshot = {
      ...EMPTY_PARTY,
      ...doc.customerSnapshot,
      billingAddress: { ...EMPTY_PARTY.billingAddress, ...doc.customerSnapshot?.billingAddress },
      shippingAddress: { ...EMPTY_PARTY.shippingAddress, ...doc.customerSnapshot?.shippingAddress },
    };
    setCustomer(party);
    const td = (doc.typeDetails || {}) as Record<string, unknown>;
    const mp =
      td.movementPurpose === 'job_work' ||
      td.movementPurpose === 'goods_transfer' ||
      td.movementPurpose === 'return' ||
      td.movementPurpose === 'other'
        ? td.movementPurpose
        : '';
    const mpc = typeof td.movementPurposeCustom === 'string' ? td.movementPurposeCustom : '';
    const dd = typeof td.dispatchDate === 'string' ? td.dispatchDate : '';
    const ref = typeof td.referenceNumber === 'string' ? td.referenceNumber : '';
    const tr = typeof td.transporterName === 'string' ? td.transporterName : '';
    const vn = typeof td.vehicleNumber === 'string' ? td.vehicleNumber : '';
    const tref = typeof td.transportReference === 'string' ? td.transportReference : '';
    setMovementPurpose(mp);
    setMovementPurposeCustom(mpc);
    setDispatchDate(dd);
    setReferenceNumber(ref);
    setTransporterName(tr);
    setVehicleNumber(vn);
    setTransportReference(tref);
    const nextLines = (doc.lines || []).map(hydrateLine);
    setLines(nextLines);
    setTerms(doc.terms || '');
    setNotes(doc.notes || '');
    setCalcLinesById(new Map((doc.lines || []).map((l) => [l.lineId, l])));
    setValuationSummary(extractValuationFromTypeDetails(td));
    setIsCalcStale(false);
    setCalcError(null);
    setSavedSnapshot(
      JSON.stringify({
        customerId: doc.customerId,
        customer: party,
        movementPurpose: mp,
        movementPurposeCustom: mpc,
        dispatchDate: dd,
        referenceNumber: ref,
        transporterName: tr,
        vehicleNumber: vn,
        transportReference: tref,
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
        const cfg = await invoiceDraftService.getConfig(signal, 'challan');
        if (signal?.aborted) return;
        setConfig(cfg);

        if (id) {
          const res = await invoiceDraftService.getById(id, signal, 'challan');
          if (signal?.aborted) return;
          hydrate(res.document);
        } else {
          const initialTerms = cfg.defaults?.terms || '';
          const initialNotes = cfg.defaults?.notes || '';
          const emptyParty: DocumentPartySnapshot = {
            ...EMPTY_PARTY,
            billingAddress: { ...EMPTY_PARTY.billingAddress },
            shippingAddress: { ...EMPTY_PARTY.shippingAddress },
          };
          setTerms(initialTerms);
          setNotes(initialNotes);
          setSavedSnapshot(
            JSON.stringify({
              customerId: null,
              customer: emptyParty,
              movementPurpose: '',
              movementPurposeCustom: '',
              dispatchDate: '',
              referenceNumber: '',
              transporterName: '',
              vehicleNumber: '',
              transportReference: '',
              lines: [],
              terms: initialTerms,
              notes: initialNotes,
            })
          );
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(
          err instanceof Error ? err.message : 'Failed to load delivery challan editor.'
        );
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
    document.querySelector<HTMLInputElement>(`[data-dc-qty="${addedId}"]`)?.focus();
  }, [lines]);

  const calcSignature = useMemo(() => {
    const lineInputs = lines.filter((l) => l.name.trim().length > 0).map(toChallanLinePayload);
    return JSON.stringify(lineInputs);
  }, [lines]);

  const isFirstCalcRef = useRef(true);
  useEffect(() => {
    if (isLoading || !config) return;
    if (isFirstCalcRef.current) {
      isFirstCalcRef.current = false;
      if (id) return;
    }
    const lineInputs = JSON.parse(calcSignature) as LineRequestPayload[];
    calcAbortRef.current?.abort();
    if (lineInputs.length === 0) {
      setValuationSummary(null);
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
          { type: 'challan', taxMode: 'non_gst', placeOfSupplyCode: '', lines: lineInputs },
          controller.signal
        );
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setValuationSummary(res.valuationSummary ?? null);
        setCalcLinesById(new Map(res.lines.map((l) => [l.lineId, l])));
        setIsCalcStale(false);
      } catch (err) {
        if (controller.signal.aborted || seq !== calcSeqRef.current) return;
        setCalcError(err instanceof Error ? err.message : 'Valuation check failed.');
        setIsCalcStale(true);
      } finally {
        if (!controller.signal.aborted && seq === calcSeqRef.current) setIsCalculating(false);
      }
    }, 320);
    return () => window.clearTimeout(t);
  }, [calcSignature, config, id, isLoading]);

  useEffect(() => () => calcAbortRef.current?.abort(), []);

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
      shippingAddress: {
        ...EMPTY_PARTY.shippingAddress,
        ...(c.shippingAddress?.line1 ? c.shippingAddress : c.billingAddress),
      },
    });
    itemSearchRef.current?.focus();
  };

  const addCatalogItem = (it: ItemDTO) => {
    // Reference catalog metadata only; do NOT pre-fill commercial invoice pricing as declared value
    const next: ChallanLineForm = {
      lineId: createClientKey(),
      catalogItemId: it.id,
      itemType: it.type,
      name: it.name,
      description: it.description || '',
      unit: it.unit || '',
      hsnSacCode: it.hsnSacCode || '',
      quantity: '1',
      declaredUnitValue: '',
    };
    lastAddedLineRef.current = next.lineId;
    setLines((prev) => [...prev, next]);
  };

  const addManualLine = (initialName = '') => {
    const next = createEmptyChallanLine(initialName);
    lastAddedLineRef.current = next.lineId;
    setLines((prev) => [...prev, next]);
  };

  const updateLine = (lineId: string, patch: Partial<ChallanLineForm>) =>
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
      document.querySelector<HTMLInputElement>(`[data-dc-qty="${target}"]`)?.focus();
    }
  }, [lines]);

  // Scoped keyboard navigation strictly across visible challan fields (qty & optional declaredUnitValue).
  const handleLineNav = (
    e: React.KeyboardEvent<HTMLInputElement>,
    lineId: string,
    field: 'qty' | 'decl'
  ) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const idx = lines.findIndex((l) => l.lineId === lineId);
      const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < lines.length) {
        const target = document.querySelector<HTMLInputElement>(
          `[data-dc-${field}="${lines[nextIdx].lineId}"]`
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
      document.querySelector<HTMLInputElement>(`[data-dc-decl="${lineId}"]`)?.focus();
    } else {
      itemSearchRef.current?.focus();
    }
  };

  const handleSave = useCallback(
    async (opts?: { previewAfter?: boolean; skipRouteReplace?: boolean }): Promise<boolean> => {
      if (isSaving || submittingRef.current) return false;
      if (lines.some((l) => !l.name.trim())) {
        setSaveError('Every challan item requires a name.');
        return false;
      }
      setSaveError(null);
      setSaveErrorCode(null);
      setSaveNotice(null);
      submittingRef.current = true;
      setIsSaving(true);
      const snapAtStart = latestSnapshotRef.current;

      const payload = {
        taxMode: 'non_gst' as const,
        placeOfSupplyCode: '',
        customerId,
        customerSnapshot: customer,
        lines: lines.map(toChallanLinePayload),
        typeDetails: {
          movementPurpose,
          movementPurposeCustom: movementPurpose === 'other' ? movementPurposeCustom : '',
          dispatchDate,
          referenceNumber,
          transporterName,
          vehicleNumber,
          transportReference,
        },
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
          'Your previous save attempt had an unclear network outcome and you edited the challan afterwards. Check Delivery Challans before retrying, or click "Start New Draft Save".'
        );
        submittingRef.current = false;
        setIsSaving(false);
        return false;
      }

      try {
        const res = !persistedDoc
          ? await invoiceDraftService.createDraft(payload, createKeyRef.current, 'challan')
          : await invoiceDraftService.updateDraft(
              persistedDoc.id,
              persistedDoc.revision,
              payload,
              'challan'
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
          const mp =
            td.movementPurpose === 'job_work' ||
            td.movementPurpose === 'goods_transfer' ||
            td.movementPurpose === 'return' ||
            td.movementPurpose === 'other'
              ? td.movementPurpose
              : '';
          setPersistedDoc(s);
          setSavedSnapshot(
            JSON.stringify({
              customerId: s.customerId,
              customer: party,
              movementPurpose: mp,
              movementPurposeCustom: typeof td.movementPurposeCustom === 'string' ? td.movementPurposeCustom : '',
              dispatchDate: typeof td.dispatchDate === 'string' ? td.dispatchDate : '',
              referenceNumber: typeof td.referenceNumber === 'string' ? td.referenceNumber : '',
              transporterName: typeof td.transporterName === 'string' ? td.transporterName : '',
              vehicleNumber: typeof td.vehicleNumber === 'string' ? td.vehicleNumber : '',
              transportReference: typeof td.transportReference === 'string' ? td.transportReference : '',
              lines: (s.lines || []).map(hydrateLine),
              terms: s.terms || '',
              notes: s.notes || '',
            })
          );
          setSaveNotice(`Challan draft saved (rev ${s.revision}). Newer unsaved edits preserved.`);
          if (isNew && !opts?.skipRouteReplace) {
            navBypassRef.current(`/challans/${s.id}/edit`, { replace: true });
          }
          return true;
        }
        hydrate(res.document);
        setSaveNotice(`Challan draft saved (rev ${res.document.revision}). No number assigned.`);
        if (opts?.previewAfter) {
          navBypassRef.current(`/challans/${res.document.id}/preview?rev=${res.document.revision}`);
          return true;
        }
        if (isNew && !opts?.skipRouteReplace) {
          navBypassRef.current(`/challans/${res.document.id}/edit`, { replace: true });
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
    [
      customer,
      customerId,
      dispatchDate,
      hydrate,
      isNew,
      isSaving,
      lines,
      movementPurpose,
      movementPurposeCustom,
      notes,
      persistedDoc,
      referenceNumber,
      terms,
      transportReference,
      transporterName,
      vehicleNumber,
    ]
  );

  const navGuard = useUnsavedNavigationGuard({
    isDirty,
    isSaving,
    documentLabel: 'Delivery Challan Draft',
    onSave: () => handleSave({ skipRouteReplace: true }),
  });
  navBypassRef.current = navGuard.navigateBypassingGuard;

  const completion = useDocumentCompletion({
    docType: 'challan',
    taxMode: 'non_gst',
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
    validateBeforeOpen: () => {
      if (!movementPurpose) return 'Select a movement purpose before completing this delivery challan.';
      if (movementPurpose === 'other' && !movementPurposeCustom.trim()) {
        return 'Specify the custom movement purpose when "Other" is selected.';
      }
      return null;
    },
    onIssued: (issuedDoc) => {
      navBypassRef.current(`/documents/history/${issuedDoc.id}?type=challan&completed=1`, {
        replace: true,
      });
    },
    onPending: (_docId, msg) => setSaveError(msg),
  });

  const handleSafeCancel = useCallback(() => {
    if (isSaving) return;
    navigate('/challans');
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

  if (isLoading) return <LoadingState message="Loading delivery challan editor..." />;
  if (loadError && !config) return <ErrorState message={loadError} onRetry={() => void loadInitial()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={persistedDoc ? 'Edit Delivery Challan Draft' : 'New Delivery Challan'}
        subtitle={
          persistedDoc
            ? `Challan Draft (Unnumbered) • Revision ${persistedDoc.revision}`
            : 'Challan Draft (Unnumbered) • Quantity-first goods movement'
        }
        actions={
          <>
            <StatusBadge
              label={isDirty ? 'Unsaved Changes' : 'Challan Draft'}
              tone={isDirty ? 'warning' : 'info'}
            />
            <Button variant="outline" size="sm" disabled={isSaving} onClick={handleSafeCancel}>
              Cancel
            </Button>
            <Button variant="secondary" size="sm" isLoading={isSaving} onClick={() => void handleSave()}>
              Save Draft
            </Button>
            <Button size="sm" isLoading={isSaving} onClick={() => void handleSave({ previewAfter: true })}>
              Save &amp; Preview
            </Button>
            <Button
              size="sm"
              variant={completion.availability.enabled ? 'primary' : 'outline'}
              disabled={!completion.availability.enabled || isSaving || completion.isCompleting}
              title={completion.availability.reason || 'Open completion confirmation (Ctrl+Enter)'}
              onClick={completion.openCompletion}
            >
              Complete Challan
            </Button>
          </>
        }
      />
      {!completion.availability.enabled && completion.availability.reason && (
        <p className="text-xs text-[var(--bm-warning-text)] bg-[var(--bm-warning-soft)] rounded-lg px-3 py-2">
          <strong>Complete Challan unavailable:</strong> {completion.availability.reason}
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
      {saveNotice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-2.5 text-sm"
        >
          {saveNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Recipient &amp; Delivery Address</h2>
          <CustomerSearch
            inputRef={customerSearchRef}
            onSelectCustomer={applyCustomer}
            onQuickCreate={(seed) => {
              setQuickCustSeed(seed);
              setShowQuickCustomer(true);
            }}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="sm:col-span-2">
              <label htmlFor="dc-cust-name" className={LABEL_CLASS}>
                Recipient / Consignee Name
              </label>
              <input
                id="dc-cust-name"
                type="text"
                value={customer.name}
                onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="dc-cust-phone" className={LABEL_CLASS}>
                Phone
              </label>
              <input
                id="dc-cust-phone"
                type="tel"
                value={customer.phone}
                onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="dc-cust-gstin" className={LABEL_CLASS}>
                GSTIN (Optional)
              </label>
              <input
                id="dc-cust-gstin"
                type="text"
                maxLength={15}
                value={customer.gstin}
                onChange={(e) =>
                  setCustomer((c) => ({ ...c, gstin: e.target.value.toUpperCase() }))
                }
                className={`${INPUT_CLASS} uppercase`}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="dc-ship-line1" className={LABEL_CLASS}>
                Delivery Address Line 1
              </label>
              <input
                id="dc-ship-line1"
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
              <label htmlFor="dc-ship-city" className={LABEL_CLASS}>
                City
              </label>
              <input
                id="dc-ship-city"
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
              <label htmlFor="dc-ship-state" className={LABEL_CLASS}>
                State &amp; PIN
              </label>
              <div className="flex gap-2">
                <input
                  id="dc-ship-state"
                  type="text"
                  placeholder="State"
                  value={customer.shippingAddress.state}
                  onChange={(e) =>
                    setCustomer((c) => ({
                      ...c,
                      shippingAddress: { ...c.shippingAddress, state: e.target.value },
                    }))
                  }
                  className={INPUT_CLASS}
                />
                <input
                  type="text"
                  aria-label="Delivery PIN code"
                  placeholder="PIN"
                  maxLength={6}
                  inputMode="numeric"
                  value={customer.shippingAddress.pinCode}
                  onChange={(e) =>
                    setCustomer((c) => ({
                      ...c,
                      shippingAddress: { ...c.shippingAddress, pinCode: e.target.value },
                    }))
                  }
                  className={`${INPUT_CLASS} w-28 font-mono`}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Movement &amp; Transport Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dc-purpose" className={LABEL_CLASS}>
                Movement Purpose
              </label>
              <select
                id="dc-purpose"
                value={movementPurpose}
                onChange={(e) => setMovementPurpose(e.target.value as ChallanMovementPurpose | '')}
                className={INPUT_CLASS}
              >
                <option value="">Select purpose...</option>
                <option value="job_work">Job Work</option>
                <option value="goods_transfer">Goods Transfer</option>
                <option value="return">Return</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="dc-dispatch" className={LABEL_CLASS}>
                Dispatch Date
              </label>
              <input
                id="dc-dispatch"
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            {movementPurpose === 'other' && (
              <div className="sm:col-span-2">
                <label htmlFor="dc-purpose-custom" className={LABEL_CLASS}>
                  Custom Purpose Description
                </label>
                <input
                  id="dc-purpose-custom"
                  type="text"
                  maxLength={80}
                  value={movementPurposeCustom}
                  onChange={(e) => setMovementPurposeCustom(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            )}
            <div>
              <label htmlFor="dc-ref" className={LABEL_CLASS}>
                Reference / PO / Job No.
              </label>
              <input
                id="dc-ref"
                type="text"
                maxLength={80}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="dc-vehicle" className={LABEL_CLASS}>
                Vehicle Number
              </label>
              <input
                id="dc-vehicle"
                type="text"
                maxLength={30}
                placeholder="e.g. MH12AB1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                className={`${INPUT_CLASS} uppercase font-mono`}
              />
            </div>
            <div>
              <label htmlFor="dc-transporter" className={LABEL_CLASS}>
                Transporter Name
              </label>
              <input
                id="dc-transporter"
                type="text"
                maxLength={120}
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="dc-tref" className={LABEL_CLASS}>
                LR / Transport Ref
              </label>
              <input
                id="dc-tref"
                type="text"
                maxLength={80}
                value={transportReference}
                onChange={(e) => setTransportReference(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <p className="text-[11px] text-[var(--bm-text-muted)] pt-1">
            No e-way bill generation, GST treatment, or stock movement is applied in this phase.
          </p>
        </section>
      </div>

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--bm-text)]">
              Goods / Items ({lines.length})
            </h2>
            <Button type="button" size="sm" variant="outline" onClick={() => addManualLine('')}>
              <PlusIcon className="w-4 h-4" /> Add Manual Item
            </Button>
          </div>
          <CatalogItemSearch
            inputRef={itemSearchRef}
            onSelectItem={addCatalogItem}
            onAddManual={addManualLine}
            onQuickCreate={(seed) => {
              setQuickItemSeed(seed);
              setShowQuickItem(true);
            }}
          />
        </div>

        {lines.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--bm-text-muted)]">
            Add items from your catalog or manually to prepare this delivery challan.
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-8">#</th>
                    <th className="px-3 py-2.5 min-w-[220px]">Item Description</th>
                    <th className="px-2 py-2.5 w-24">HSN / SAC</th>
                    <th className="px-2 py-2.5 w-24">Qty</th>
                    <th className="px-2 py-2.5 w-24">Unit</th>
                    <th className="px-2 py-2.5 w-36">Decl. Unit Value (₹)</th>
                    <th className="px-3 py-2.5 w-32 text-right">Decl. Line Value</th>
                    <th className="px-2 py-2.5 w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {lines.map((line, idx) => {
                    const calc = calcLinesById.get(line.lineId);
                    const declLineVal =
                      calc && typeof calc.declaredLineValuePaise === 'number'
                        ? formatPaiseINR(calc.declaredLineValuePaise)
                        : '—';
                    return (
                      <tr key={line.lineId}>
                        <td className="px-3 py-2 font-mono text-[var(--bm-text-muted)]">{idx + 1}</td>
                        <td className="px-3 py-2 space-y-1">
                          <input
                            type="text"
                            value={line.name}
                            onChange={(e) => updateLine(line.lineId, { name: e.target.value })}
                            placeholder="Item name"
                            className={INPUT_CLASS}
                          />
                          <input
                            type="text"
                            value={line.description}
                            onChange={(e) => updateLine(line.lineId, { description: e.target.value })}
                            placeholder="Optional specs / batch / notes"
                            className="w-full rounded-lg border border-[var(--bm-border)] bg-transparent px-2 py-1 text-xs text-[var(--bm-text-secondary)]"
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={line.hsnSacCode}
                            onChange={(e) => updateLine(line.lineId, { hsnSacCode: e.target.value })}
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            inputMode="decimal"
                            data-dc-qty={line.lineId}
                            value={line.quantity}
                            onKeyDown={(e) => handleLineNav(e, line.lineId, 'qty')}
                            onChange={(e) => updateLine(line.lineId, { quantity: e.target.value })}
                            className={`${INPUT_CLASS} text-right font-mono`}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            list="dc-common-units"
                            value={line.unit}
                            onChange={(e) => updateLine(line.lineId, { unit: e.target.value })}
                            className={INPUT_CLASS}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            inputMode="decimal"
                            data-dc-decl={line.lineId}
                            placeholder="Optional"
                            value={line.declaredUnitValue}
                            onKeyDown={(e) => handleLineNav(e, line.lineId, 'decl')}
                            onChange={(e) =>
                              updateLine(line.lineId, { declaredUnitValue: e.target.value })
                            }
                            className={`${INPUT_CLASS} text-right font-mono`}
                          />
                        </td>
                        <td className="px-3 py-2 align-top text-right font-mono font-semibold whitespace-nowrap">
                          {declLineVal}
                        </td>
                        <td className="px-2 py-2 align-top text-right">
                          <button
                            type="button"
                            aria-label={`Remove line ${idx + 1}`}
                            onClick={() => removeLine(line.lineId)}
                            className="p-1.5 text-[var(--bm-danger-text)]"
                          >
                            <CloseIcon className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden divide-y divide-[var(--bm-border)]">
              {lines.map((line, idx) => {
                const calc = calcLinesById.get(line.lineId);
                const declLineVal =
                  calc && typeof calc.declaredLineValuePaise === 'number'
                    ? formatPaiseINR(calc.declaredLineValuePaise)
                    : 'Not declared';
                return (
                  <div key={line.lineId} className="p-4 space-y-3">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono text-[var(--bm-text-muted)]">Item #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeLine(line.lineId)}
                        className="text-[var(--bm-danger-text)] font-medium"
                      >
                        Remove
                      </button>
                    </div>
                    <input
                      type="text"
                      value={line.name}
                      onChange={(e) => updateLine(line.lineId, { name: e.target.value })}
                      placeholder="Item name"
                      className={INPUT_CLASS}
                    />
                    <div className="grid grid-cols-2 gap-2">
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
                          list="dc-common-units"
                          value={line.unit}
                          onChange={(e) => updateLine(line.lineId, { unit: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>HSN / SAC</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={line.hsnSacCode}
                          onChange={(e) => updateLine(line.lineId, { hsnSacCode: e.target.value })}
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Decl. Unit Value (₹)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Optional"
                          value={line.declaredUnitValue}
                          onChange={(e) =>
                            updateLine(line.lineId, { declaredUnitValue: e.target.value })
                          }
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center pt-1">
                      <span className="text-xs text-[var(--bm-text-muted)]">Declared line value</span>
                      <span className="font-mono font-bold text-sm">{declLineVal}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <datalist id="dc-common-units">
        {UNIT_SUGGESTIONS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <div>
            <label htmlFor="dc-terms" className={LABEL_CLASS}>
              Dispatch Terms / Instructions
            </label>
            <textarea
              id="dc-terms"
              rows={3}
              maxLength={2000}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="dc-notes" className={LABEL_CLASS}>
              Notes (Optional)
            </label>
            <textarea
              id="dc-notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </section>

        <section className="lg:col-span-5 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--bm-text)]">Declared Valuation Summary</h2>
            {(isCalculating || isCalcStale) && (
              <span className="text-[11px] text-[var(--bm-text-muted)]">Updating…</span>
            )}
          </div>

          {calcError && (
            <div role="alert" className="p-2.5 rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] text-xs">
              {calcError}
            </div>
          )}

          {!valuationSummary || valuationSummary.valuationStatus === 'none' ? (
            <p className="text-sm text-[var(--bm-text-secondary)]">
              Quantity-only challan — no declared valuation entered. Leave unit values blank if
              this movement carries no declared value; enter <code className="font-mono">0</code>{' '}
              only for an explicit zero declared value.
            </p>
          ) : valuationSummary.valuationStatus === 'complete' ? (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-[var(--bm-text-secondary)]">Total Declared Value</span>
                <span className="text-xl font-bold font-mono text-[var(--bm-text)]">
                  {valuationSummary.totalDeclaredValuePaise !== null
                    ? formatPaiseINR(valuationSummary.totalDeclaredValuePaise)
                    : '—'}
                </span>
              </div>
              <p className="text-xs text-[var(--bm-text-muted)]">
                All {valuationSummary.valuedLineCount}{' '}
                {valuationSummary.valuedLineCount === 1 ? 'line has' : 'lines have'} a declared
                value.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-[var(--bm-text-secondary)]">
                  Valued Lines Subtotal ({valuationSummary.valuedLineCount}/
                  {valuationSummary.valuedLineCount + valuationSummary.unvaluedLineCount})
                </span>
                <span className="text-xl font-bold font-mono text-[var(--bm-text)]">
                  {valuationSummary.totalDeclaredValuePaise !== null
                    ? formatPaiseINR(valuationSummary.totalDeclaredValuePaise)
                    : '—'}
                </span>
              </div>
              <p className="text-xs text-[var(--bm-warning-text)]">
                Partial valuation: {valuationSummary.unvaluedLineCount}{' '}
                {valuationSummary.unvaluedLineCount === 1 ? 'line has' : 'lines have'} no declared
                value. This is not a complete document total.
              </p>
            </div>
          )}

          <p className="text-[11px] text-[var(--bm-text-muted)] border-t border-[var(--bm-border)] pt-3">
            Delivery challan drafts do not apply invoice GST, discounts, or stock movement. Official
            challan issuance remains server-locked. Click <strong>Save &amp; Preview</strong> to
            Print, Download PDF, or share via WhatsApp/Email.
          </p>
        </section>
      </div>

      <QuickCreateCustomerDialog
        open={showQuickCustomer}
        initialName={quickCustSeed}
        onClose={() => setShowQuickCustomer(false)}
        onCreated={applyCustomer}
      />
      <QuickCreateItemDialog
        open={showQuickItem}
        initialName={quickItemSeed}
        taxMode="non_gst"
        permittedGstRates={[]}
        submitLabel="Create & Add to Challan"
        onClose={() => setShowQuickItem(false)}
        onCreated={addCatalogItem}
      />
      <UnsavedChangesDialog {...navGuard.dialogProps} />
      <DocumentCompletionDialog
        open={completion.isOpen}
        docType="challan"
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
