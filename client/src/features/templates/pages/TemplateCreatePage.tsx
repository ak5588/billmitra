import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { DocumentType } from '../../admin/types';
import { templateService } from '../services/templateService';
import type { RendererMetadataDTO } from '../types';
import { Button } from '../../../components/ui/Button';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';

export const TemplateCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const [renderers, setRenderers] = useState<RendererMetadataDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [docType, setDocType] = useState<DocumentType>('invoice');
  const [name, setName] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await templateService.listRenderers();
        setRenderers(res.renderers);
        if (res.renderers.length > 0) {
          setSelectedKey(`${res.renderers[0].rendererKey}@${res.renderers[0].rendererVersion}`);
          setDocType(res.renderers[0].supportedDocumentTypes[0]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load registered renderers.');
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const selectedRenderer = renderers.find(
    (r) => `${r.rendererKey}@${r.rendererVersion}` === selectedKey
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRenderer) return;
    setError(null);
    setIsSaving(true);
    try {
      const schemaRes = await templateService.getRendererSchema(
        selectedRenderer.rendererKey,
        selectedRenderer.rendererVersion
      );
      const cleanKey =
        templateKey.trim().toLowerCase() ||
        `${docType}-${selectedRenderer.rendererKey}`.slice(0, 64);

      const config = {
        ...schemaRes.schema.defaultConfig,
        templateKey: cleanKey,
        documentType: docType,
        rendererKey: selectedRenderer.rendererKey,
        rendererVersion: selectedRenderer.rendererVersion,
      };

      const created = await templateService.createDraft({
        name: name.trim(),
        sourceKind: selectedRenderer.sourceKind,
        config,
      });
      navigate(`/admin/templates/${created.template.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create template draft.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <LoadingState message="Loading registered renderers..." />;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="New Template"
        subtitle="Create a draft from a reviewed, deployed renderer or switch to Declarative JSON Import."
        actions={
          <Link
            to="/admin/templates/import"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Import JSON Code Instead
          </Link>
        }
      />

      {error && <ErrorState message={error} />}

      <form
        onSubmit={handleCreate}
        className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-5"
      >
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
            Select Registered Renderer
          </p>
          <p className="text-xs text-[var(--bm-text-muted)]">
            Renderers listed below are statically reviewed TypeScript modules deployed in the server
            codebase. No arbitrary code is executed in the browser.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {renderers.map((r) => {
              const id = `${r.rendererKey}@${r.rendererVersion}`;
              const active = selectedKey === id;
              return (
                <label
                  key={id}
                  className={`rounded-xl border p-4 cursor-pointer space-y-1.5 transition-colors ${
                    active
                      ? 'border-[var(--bm-primary)] bg-[var(--bm-primary-soft)]/50'
                      : 'border-[var(--bm-border-strong)] hover:bg-[var(--bm-surface-muted)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="renderer"
                    className="sr-only"
                    checked={active}
                    onChange={() => {
                      setSelectedKey(id);
                      if (!r.supportedDocumentTypes.includes(docType)) {
                        setDocType(r.supportedDocumentTypes[0]);
                      }
                    }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[var(--bm-text)]">
                      {r.displayName}
                    </span>
                    <StatusBadge
                      label={r.sourceKind === 'code_renderer' ? 'Code' : 'Declarative'}
                      tone={r.sourceKind === 'code_renderer' ? 'info' : 'neutral'}
                    />
                  </div>
                  <p className="font-mono text-xs text-[var(--bm-text-muted)]">
                    {r.rendererKey} v{r.rendererVersion}
                  </p>
                  <p className="text-xs text-[var(--bm-text-secondary)]">{r.description}</p>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="new-tpl-name" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Template Name *
            </label>
            <input
              id="new-tpl-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Classic Blue Invoice"
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            />
          </div>

          <div>
            <label htmlFor="new-tpl-key" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Template Family Key (lowercase hyphens)
            </label>
            <input
              id="new-tpl-key"
              type="text"
              maxLength={64}
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value.toLowerCase())}
              placeholder="e.g. classic-blue-invoice"
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm font-mono text-[var(--bm-text)]"
            />
          </div>

          <div>
            <label htmlFor="new-tpl-type" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Document Type
            </label>
            <select
              id="new-tpl-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocumentType)}
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            >
              {(selectedRenderer?.supportedDocumentTypes || ['invoice']).map((t) => (
                <option key={t} value={t}>
                  {t === 'invoice'
                    ? 'Invoice'
                    : t === 'quotation'
                      ? 'Quotation (Preview Foundation)'
                      : 'Delivery Challan (Preview Foundation)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={() => navigate('/admin/templates')}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSaving}>
            Create Draft Template
          </Button>
        </div>
      </form>
    </div>
  );
};
