import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { templateService } from '../services/templateService';
import type { DeclarativeTemplateConfig, TemplateDTO, TemplateValidationIssue } from '../types';
import { TemplatePreviewPanel } from '../components/TemplatePreviewPanel';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';

const REQUIRED_SECTIONS: Record<string, Set<string>> = {
  invoice: new Set([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
    'taxSummary',
    'grandTotal',
  ]),
  quotation: new Set([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
    'grandTotal',
  ]),
  challan: new Set([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
  ]),
};

export const TemplateEditPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [tpl, setTpl] = useState<TemplateDTO | null>(null);
  const [name, setName] = useState('');
  const [config, setConfig] = useState<DeclarativeTemplateConfig | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [mode, setMode] = useState<'form' | 'json'>('form');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<TemplateValidationIssue[]>([]);
  const [showDiscard, setShowDiscard] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await templateService.getById(id);
      setTpl(res.template);
      setName(res.template.name);
      setConfig(res.template.config);
      setJsonText(JSON.stringify(res.template.config, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load template.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchMode = (nextMode: 'form' | 'json') => {
    setError(null);
    if (nextMode === 'json' && config) {
      setJsonText(JSON.stringify(config, null, 2));
      setMode('json');
      return;
    }
    if (nextMode === 'form') {
      try {
        const parsed = JSON.parse(jsonText) as DeclarativeTemplateConfig;
        setConfig(parsed);
        setMode('form');
      } catch {
        setError('Fix malformed JSON before switching back to the structured form.');
      }
    }
  };

  const getCurrentConfig = (): DeclarativeTemplateConfig => {
    if (mode === 'json') {
      return JSON.parse(jsonText) as DeclarativeTemplateConfig;
    }
    if (!config) throw new Error('Template configuration unavailable.');
    return config;
  };

  const handleSave = async () => {
    if (!tpl) return;
    setError(null);
    setIssues([]);
    let currentCfg: DeclarativeTemplateConfig;
    try {
      currentCfg = getCurrentConfig();
    } catch (err) {
      setError(`Malformed JSON: ${err instanceof Error ? err.message : 'Parse error'}`);
      return;
    }

    setIsSaving(true);
    try {
      await templateService.updateDraft(tpl.id, {
        name: name.trim(),
        config: currentCfg,
        expectedRevision: tpl.revision,
      });
      navigate(`/admin/templates/${tpl.id}`, { replace: true });
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
      if (Array.isArray(err?.data?.issues)) {
        setIssues(err.data.issues as TemplateValidationIssue[]);
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!id) return <ErrorState message="Invalid template link." />;
  if (isLoading) return <LoadingState message="Loading draft template..." />;
  if (!tpl || !config) return <ErrorState message={error || 'Template not found.'} />;

  if (tpl.status !== 'draft') {
    return (
      <div className="space-y-4 max-w-2xl">
        <PageHeader title={tpl.name} subtitle={`Status: ${tpl.status}`} />
        <div
          role="alert"
          className="rounded-xl bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] p-5 text-sm space-y-3"
        >
          <p>
            Published and retired template versions are immutable. Duplicate this version to create
            an editable draft.
          </p>
          <Link
            to={`/admin/templates/${tpl.id}`}
            className="inline-flex px-3 py-1.5 rounded-lg bg-[var(--bm-surface)] border border-[var(--bm-border-strong)] text-[var(--bm-text)] font-medium"
          >
            Back to Template Details
          </Link>
        </div>
      </div>
    );
  }

  const reqSections = REQUIRED_SECTIONS[tpl.documentType] || new Set<string>();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Edit Draft: ${tpl.name}`}
        subtitle={`${tpl.templateKey} • v${tpl.versionNumber} • Revision ${tpl.revision}`}
        actions={
          <>
            <Button variant="outline" onClick={() => setShowDiscard(true)}>
              Cancel
            </Button>
            <Button isLoading={isSaving} onClick={() => void handleSave()}>
              Save Draft
            </Button>
          </>
        }
      />

      {error && <ErrorState message={error} />}
      {issues.length > 0 && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] p-4 text-xs space-y-1"
        >
          {issues.map((iss, i) => (
            <p key={i}>
              <code className="font-mono">{iss.path}</code>: {iss.message}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--bm-border)] pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => switchMode('form')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  mode === 'form'
                    ? 'bg-[var(--bm-primary)] text-white'
                    : 'bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)]'
                }`}
              >
                Structured Settings
              </button>
              <button
                type="button"
                onClick={() => switchMode('json')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  mode === 'json'
                    ? 'bg-[var(--bm-primary)] text-white'
                    : 'bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)]'
                }`}
              >
                JSON Code
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="edit-tpl-name" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Template Name
            </label>
            <input
              id="edit-tpl-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            />
          </div>

          {mode === 'form' ? (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Primary Color</label>
                  <input
                    type="color"
                    value={config.theme.primaryColor}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: { ...config.theme, primaryColor: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full h-9 rounded border border-[var(--bm-border-strong)] cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Secondary Color</label>
                  <input
                    type="color"
                    value={config.theme.secondaryColor}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: { ...config.theme, secondaryColor: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full h-9 rounded border border-[var(--bm-border-strong)] cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Base Font Size</label>
                  <input
                    type="number"
                    min={7}
                    max={11}
                    step={0.5}
                    value={config.theme.baseFontSize}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: { ...config.theme, baseFontSize: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Table Header Style</label>
                  <select
                    value={config.theme.tableHeaderStyle}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: {
                          ...config.theme,
                          tableHeaderStyle: e.target.value as DeclarativeTemplateConfig['theme']['tableHeaderStyle'],
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm"
                  >
                    <option value="filled">Filled (Primary)</option>
                    <option value="tinted">Tinted (Soft Accent)</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Border Style</label>
                  <select
                    value={config.theme.borderStyle}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        theme: {
                          ...config.theme,
                          borderStyle: e.target.value as DeclarativeTemplateConfig['theme']['borderStyle'],
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm"
                  >
                    <option value="lightHorizontal">Light Horizontal Lines</option>
                    <option value="fullGrid">Full Grid</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                {(
                  [
                    ['showLogo', 'Show Logo'],
                    ['showSignature', 'Show Signature'],
                    ['showStamp', 'Show Stamp'],
                    ['showPaymentQr', 'Show Payment QR'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.branding[key]}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          branding: { ...config.branding, [key]: e.target.checked },
                        })
                      }
                      className="accent-[var(--bm-primary)]"
                    />
                    {label}
                  </label>
                ))}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showPageNumbers}
                    onChange={(e) => setConfig({ ...config, showPageNumbers: e.target.checked })}
                    className="accent-[var(--bm-primary)]"
                  />
                  Page Numbers
                </label>
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--bm-text-secondary)] mb-2">
                  Sections (required sections cannot be hidden)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {config.sections.map((sec, idx) => {
                    const locked = reqSections.has(sec.type);
                    return (
                      <label
                        key={`${sec.type}-${idx}`}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                          locked
                            ? 'border-[var(--bm-border)] bg-[var(--bm-surface-muted)]'
                            : 'border-[var(--bm-border-strong)]'
                        }`}
                      >
                        <span className="font-mono">{sec.type}</span>
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={locked ? true : sec.visible}
                          onChange={(e) => {
                            const nextSecs = [...config.sections];
                            nextSecs[idx] = { ...sec, visible: e.target.checked };
                            setConfig({ ...config, sections: nextSecs });
                          }}
                          className="accent-[var(--bm-primary)]"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--bm-text-muted)] mb-1">Footer Text</label>
                <input
                  type="text"
                  maxLength={160}
                  value={config.footerText}
                  onChange={(e) => setConfig({ ...config, footerText: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : (
            <textarea
              aria-label="Edit declarative template JSON"
              rows={20}
              spellCheck={false}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-xs font-mono text-[var(--bm-text)]"
            />
          )}
        </div>

        <TemplatePreviewPanel
          documentType={tpl.documentType}
          getUnsavedConfig={getCurrentConfig}
        />
      </div>

      <ConfirmDialog
        open={showDiscard}
        title="Discard draft edits?"
        description="Unsaved modifications will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        variant="danger"
        onCancel={() => setShowDiscard(false)}
        onConfirm={() => {
          setShowDiscard(false);
          navigate(`/admin/templates/${tpl.id}`);
        }}
      />
    </div>
  );
};
