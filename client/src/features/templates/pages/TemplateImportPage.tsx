import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { templateService } from '../services/templateService';
import type { TemplateValidationIssue } from '../types';
import type { DocumentType } from '../../admin/types';
import { TemplatePreviewPanel } from '../components/TemplatePreviewPanel';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, PageHeader } from '../../../components/ui/FeedbackStates';

export const TemplateImportPage: React.FC = () => {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [issues, setIssues] = useState<TemplateValidationIssue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);

  const isDirty = name.trim() !== '' || jsonText.trim() !== '';

  const parseJsonSafe = (): unknown | null => {
    try {
      return JSON.parse(jsonText);
    } catch (err) {
      setError(`Malformed JSON: ${err instanceof Error ? err.message : 'Unable to parse.'}`);
      return null;
    }
  };

  const handleLoadExample = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await templateService.getRendererSchema('declarative-layout', 1);
      setJsonText(JSON.stringify(res.schema.defaultConfig, null, 2));
      if (!name.trim()) setName('Imported Standard Invoice');
      setNotice('Loaded documented declarative-layout v1 example.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load example schema.');
    }
  };

  const handleFormat = () => {
    setError(null);
    const parsed = parseJsonSafe();
    if (parsed !== null) {
      setJsonText(JSON.stringify(parsed, null, 2));
    }
  };

  const handleValidate = async () => {
    setError(null);
    setNotice(null);
    setIssues([]);
    const parsed = parseJsonSafe();
    if (parsed === null) return;
    setIsBusy(true);
    try {
      const res = await templateService.validateConfig(parsed);
      if (res.valid) {
        setNotice(`Valid template configuration! Hash: ${res.configHash?.slice(0, 16)}…`);
      } else {
        setIssues(res.issues);
      }
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Validation failed.');
      if (Array.isArray(err?.data?.issues)) {
        setIssues(err.data.issues as TemplateValidationIssue[]);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveDraft = async () => {
    setError(null);
    setNotice(null);
    setIssues([]);
    if (!name.trim()) {
      setError('Template name is required.');
      return;
    }
    const parsed = parseJsonSafe();
    if (parsed === null) return;

    setIsBusy(true);
    try {
      const res = await templateService.createDraft({
        name: name.trim(),
        sourceKind: 'declarative',
        config: parsed,
      });
      navigate(`/admin/templates/${res.template.id}`, { replace: true });
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
      if (Array.isArray(err?.data?.issues)) {
        setIssues(err.data.issues as TemplateValidationIssue[]);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setNotice('Template JSON copied to clipboard.');
    } catch {
      setError('Clipboard copy was blocked by the browser.');
    }
  };

  const detectedDocType: DocumentType = (() => {
    try {
      const p = JSON.parse(jsonText);
      if (p?.documentType === 'quotation' || p?.documentType === 'challan') {
        return p.documentType;
      }
    } catch {
      // ignore
    }
    return 'invoice';
  })();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import Template Code"
        subtitle="Paste validated declarative JSON configuration (no executable JS/TS, no remote URLs, max 64 KiB)."
        actions={
          <Button
            variant="outline"
            onClick={() => (isDirty ? setShowDiscard(true) : navigate('/admin/templates'))}
          >
            Back to Templates
          </Button>
        }
      />

      {error && <ErrorState message={error} />}
      {notice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}
      {issues.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--bm-danger)]/30 bg-[var(--bm-danger-soft)] p-4 text-sm text-[var(--bm-danger-text)] space-y-1"
        >
          <p className="font-semibold">Validation issues ({issues.length}):</p>
          <ul className="list-disc pl-5 text-xs space-y-0.5">
            {issues.map((iss, idx) => (
              <li key={idx}>
                <code className="font-mono">{iss.path}</code>: {iss.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-4">
          <div>
            <label htmlFor="imp-name" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Template Name *
            </label>
            <input
              id="imp-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Compact Industrial Invoice"
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void handleLoadExample()}>
              Load Example
            </Button>
            <Button size="sm" variant="outline" onClick={handleFormat} disabled={!jsonText.trim()}>
              Format JSON
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleCopyJson()}
              disabled={!jsonText.trim()}
            >
              Copy JSON
            </Button>
            <Button
              size="sm"
              variant="secondary"
              isLoading={isBusy}
              onClick={() => void handleValidate()}
              disabled={!jsonText.trim()}
            >
              Validate
            </Button>
          </div>

          <div>
            <label htmlFor="imp-json" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
              Declarative Template JSON
            </label>
            <textarea
              id="imp-json"
              rows={20}
              spellCheck={false}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='Click "Load Example" or paste validated JSON configuration...'
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-xs font-mono text-[var(--bm-text)]"
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => (isDirty ? setShowDiscard(true) : navigate('/admin/templates'))}
            >
              Cancel
            </Button>
            <Button isLoading={isBusy} onClick={() => void handleSaveDraft()}>
              Save as Draft
            </Button>
          </div>
        </div>

        <TemplatePreviewPanel
          documentType={detectedDocType}
          getUnsavedConfig={() => {
            const parsed = JSON.parse(jsonText);
            return parsed;
          }}
        />
      </div>

      <ConfirmDialog
        open={showDiscard}
        title="Discard unsaved JSON?"
        description="Your pasted template configuration has not been saved as a draft."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        variant="danger"
        onCancel={() => setShowDiscard(false)}
        onConfirm={() => {
          setShowDiscard(false);
          navigate('/admin/templates');
        }}
      />
    </div>
  );
};
