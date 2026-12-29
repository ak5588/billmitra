import React, { useCallback, useEffect, useState } from 'react';
import { templateService } from '../../templates/services/templateService';
import type { TemplateDTO } from '../../templates/types';
import type { DocumentType } from '../types';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';

interface BusinessTemplateAssignmentProps {
  businessId: string;
  businessRevision: number;
  assignedTemplates: Record<DocumentType, string | null>;
  onUpdated: () => void;
}

const DOC_TYPES: Array<{ type: DocumentType; label: string; previewOnly: boolean }> = [
  { type: 'invoice', label: 'Invoice', previewOnly: false },
  { type: 'quotation', label: 'Quotation', previewOnly: true },
  { type: 'challan', label: 'Delivery Challan', previewOnly: true },
];

export const BusinessTemplateAssignment: React.FC<BusinessTemplateAssignmentProps> = ({
  businessId,
  businessRevision,
  assignedTemplates,
  onUpdated,
}) => {
  const [allTemplates, setAllTemplates] = useState<TemplateDTO[]>([]);
  const [selection, setSelection] = useState<Record<DocumentType, string>>({
    invoice: assignedTemplates.invoice || '',
    quotation: assignedTemplates.quotation || '',
    challan: assignedTemplates.challan || '',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [busyType, setBusyType] = useState<DocumentType | null>(null);
  const [clearTarget, setClearTarget] = useState<DocumentType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setSelection({
      invoice: assignedTemplates.invoice || '',
      quotation: assignedTemplates.quotation || '',
      challan: assignedTemplates.challan || '',
    });
  }, [assignedTemplates]);

  const loadTemplates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await templateService.listTemplates({ page: 1, limit: 100 });
      setAllTemplates(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load templates.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleAssign = async (docType: DocumentType) => {
    const templateId = selection[docType] || null;
    if (!templateId) return;
    setBusyType(docType);
    setError(null);
    setNotice(null);
    try {
      await templateService.assignToBusiness(businessId, docType, templateId, businessRevision);
      setNotice(`Assigned ${docType} template successfully. Existing documents remain unchanged.`);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign template.');
    } finally {
      setBusyType(null);
    }
  };

  const handleConfirmClear = async () => {
    if (!clearTarget) return;
    const t = clearTarget;
    setBusyType(t);
    setError(null);
    setNotice(null);
    try {
      await templateService.assignToBusiness(businessId, t, null, businessRevision);
      setClearTarget(null);
      setNotice(`Cleared ${t} template assignment.`);
      onUpdated();
    } catch (err) {
      setClearTarget(null);
      setError(err instanceof Error ? err.message : 'Failed to clear template assignment.');
    } finally {
      setBusyType(null);
    }
  };

  return (
    <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl shadow p-6 space-y-5">
      <div className="border-b border-[var(--bm-border)] pb-3">
        <h3 className="text-lg font-semibold text-[var(--bm-text)]">Document Templates</h3>
        <p className="text-xs text-[var(--bm-text-muted)] mt-0.5">
          Assign an exact published template version per document type. Owners cannot override
          assigned templates. Assigning a template does <strong>not</strong> enable real GST
          invoice issuance (still blocked until Phase 7 &amp; statutory review).
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-md text-sm bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)]">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 rounded-md text-sm bg-[var(--bm-success-soft)] text-[var(--bm-success-text)]">
          {notice}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-[var(--bm-text-muted)]">Loading template versions...</p>
      ) : (
        <div className="space-y-4">
          {DOC_TYPES.map(({ type, label, previewOnly }) => {
            const currentId = assignedTemplates[type];
            const currentTpl = currentId
              ? allTemplates.find((t) => t.id === currentId) || null
              : null;
            const publishedOptions = allTemplates.filter(
              (t) => t.documentType === type && t.status === 'published'
            );

            return (
              <div
                key={type}
                className="rounded-lg border border-[var(--bm-border)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--bm-text)]">{label}</span>
                    {previewOnly && (
                      <StatusBadge label="Preview Foundation" tone="warning" />
                    )}
                    {currentTpl?.status === 'retired' && (
                      <StatusBadge label="Retired (Still Active)" tone="neutral" />
                    )}
                    {!currentId && (
                      <StatusBadge label="Setup Required" tone="warning" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--bm-text-secondary)] truncate">
                    {currentTpl
                      ? `Assigned: ${currentTpl.name} (v${currentTpl.versionNumber}, ${currentTpl.rendererKey}@v${currentTpl.rendererVersion})`
                      : currentId
                        ? `Assigned ID: ${currentId}`
                        : 'No template assigned.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Select published ${label} template`}
                    value={selection[type]}
                    disabled={previewOnly}
                    onChange={(e) => setSelection((s) => ({ ...s, [type]: e.target.value }))}
                    className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-1.5 text-xs text-[var(--bm-text)] min-w-[210px] disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {previewOnly ? 'Preview-only (deferred to Phase 8)' : 'Select published version...'}
                    </option>
                    {currentTpl?.status === 'retired' && (
                      <option value={currentTpl.id}>
                        {currentTpl.name} v{currentTpl.versionNumber} (Retired)
                      </option>
                    )}
                    {!previewOnly &&
                      publishedOptions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} v{t.versionNumber}
                        </option>
                      ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={previewOnly || !selection[type] || selection[type] === (currentId || '')}
                    isLoading={busyType === type}
                    onClick={() => void handleAssign(type)}
                  >
                    Assign
                  </Button>
                  {currentId && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyType === type}
                      onClick={() => setClearTarget(type)}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={clearTarget !== null}
        title="Clear Template Assignment?"
        description={`Clear the assigned ${clearTarget} template? Existing issued documents keep their captured template version.`}
        confirmLabel="Clear Assignment"
        variant="danger"
        isBusy={busyType !== null}
        onCancel={() => setClearTarget(null)}
        onConfirm={() => void handleConfirmClear()}
      />
    </section>
  );
};
