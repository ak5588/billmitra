import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { templateService } from '../services/templateService';
import type { TemplateDTO } from '../types';
import { TemplatePreviewPanel } from '../components/TemplatePreviewPanel';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';

export const TemplateDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tpl, setTpl] = useState<TemplateDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionDialog, setActionDialog] = useState<'publish' | 'retire' | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await templateService.getById(id);
      setTpl(res.template);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Template not found.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDuplicate = async () => {
    if (!tpl) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await templateService.duplicate(tpl.id);
      navigate(`/admin/templates/${res.template.id}`, { replace: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate template.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmLifecycle = async () => {
    if (!tpl || !actionDialog) return;
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (actionDialog === 'publish') {
        const res = await templateService.publish(tpl.id, tpl.revision);
        setTpl(res.template);
        setNotice('Template version published and permanently locked as immutable.');
      } else {
        const res = await templateService.retire(tpl.id, tpl.revision);
        setTpl(res.template);
        setNotice('Template retired. New assignments are blocked; existing assignments remain usable.');
      }
      setActionDialog(null);
    } catch (err) {
      setActionDialog(null);
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportJson = async () => {
    if (!tpl) return;
    const text = JSON.stringify(tpl.config, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Reusable template JSON copied to clipboard (zero business/tenant data embedded).');
    } catch {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tpl.templateKey}-v${tpl.versionNumber}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Downloaded reusable template JSON.');
    }
  };

  if (!id) return <ErrorState message="Invalid template link." />;
  if (isLoading) return <LoadingState message="Loading template..." />;
  if (error && !tpl) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} onRetry={() => void load()} />
        <Link to="/admin/templates" className="text-sm text-[var(--bm-primary)] hover:underline">
          ← Back to Templates
        </Link>
      </div>
    );
  }
  if (!tpl) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${tpl.name} (v${tpl.versionNumber})`}
        subtitle={`${tpl.templateKey} • ${tpl.documentType} • ${tpl.rendererKey}@v${tpl.rendererVersion}`}
        actions={
          <>
            <StatusBadge
              label={tpl.status}
              tone={
                tpl.status === 'published'
                  ? 'success'
                  : tpl.status === 'retired'
                    ? 'neutral'
                    : 'warning'
              }
            />
            <Button variant="outline" size="sm" onClick={() => void handleExportJson()}>
              Copy / Export JSON
            </Button>
            <Button variant="outline" size="sm" isLoading={isBusy} onClick={() => void handleDuplicate()}>
              Duplicate Version
            </Button>
            {tpl.status === 'draft' && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(`/admin/templates/${tpl.id}/edit`)}
                >
                  Edit Draft
                </Button>
                {tpl.documentType === 'invoice' && (
                  <Button size="sm" onClick={() => setActionDialog('publish')}>
                    Publish Version
                  </Button>
                )}
              </>
            )}
            {tpl.status === 'published' && (
              <Button variant="danger" size="sm" onClick={() => setActionDialog('retire')}>
                Retire Version
              </Button>
            )}
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {notice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-[var(--bm-text-muted)]">Source Method</p>
          <p className="font-semibold text-[var(--bm-text)] mt-0.5">
            {tpl.sourceKind === 'code_renderer' ? 'Code Renderer (TS)' : 'Declarative JSON'}
          </p>
        </div>
        <div>
          <p className="text-[var(--bm-text-muted)]">Renderer Identity</p>
          <p className="font-mono text-[var(--bm-text)] mt-0.5">
            {tpl.rendererKey} v{tpl.rendererVersion}
          </p>
        </div>
        <div>
          <p className="text-[var(--bm-text-muted)]">Schema Version</p>
          <p className="font-mono text-[var(--bm-text)] mt-0.5">v{tpl.schemaVersion}</p>
        </div>
        <div>
          <p className="text-[var(--bm-text-muted)]">Config Fingerprint</p>
          <p className="font-mono text-[var(--bm-text)] mt-0.5 truncate" title={tpl.configHash}>
            {tpl.configHash.slice(0, 18)}…
          </p>
        </div>
      </div>

      {tpl.documentType !== 'invoice' && (
        <div className="rounded-lg bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] px-4 py-3 text-xs">
          <strong>Preview-only foundation (Phase 8):</strong> {tpl.documentType} drafts and
          synthetic previews are supported in Phase 6. Production publication and business
          assignment remain blocked until Phase 8 approval.
        </div>
      )}

      <TemplatePreviewPanel documentType={tpl.documentType} templateId={tpl.id} autoLoad />

      <div className="pt-2 border-t border-[var(--bm-border)]">
        <Link to="/admin/templates" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          ← Back to Templates
        </Link>
      </div>

      <ConfirmDialog
        open={actionDialog === 'publish'}
        title="Publish Immutable Template Version?"
        description={`Publishing "${tpl.name}" v${tpl.versionNumber} (${tpl.documentType}, ${tpl.rendererKey}@v${tpl.rendererVersion}) runs synthetic render preflight checks and permanently locks its configuration. Published versions cannot be edited or deleted.`}
        confirmLabel="Publish Now"
        isBusy={isBusy}
        onCancel={() => setActionDialog(null)}
        onConfirm={() => void handleConfirmLifecycle()}
      />

      <ConfirmDialog
        open={actionDialog === 'retire'}
        title="Retire Template Version?"
        description="Retiring blocks new business assignments to this version. Existing assigned businesses continue using it until explicitly reassigned, and historical documents remain unaffected."
        confirmLabel="Retire Version"
        variant="danger"
        isBusy={isBusy}
        onCancel={() => setActionDialog(null)}
        onConfirm={() => void handleConfirmLifecycle()}
      />
    </div>
  );
};
