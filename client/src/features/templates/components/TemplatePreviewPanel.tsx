import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentType } from '../../admin/types';
import { FIXTURE_OPTIONS_BY_TYPE } from '../types';
import { templateService } from '../services/templateService';
import { Button } from '../../../components/ui/Button';
import { ErrorState, LoadingState } from '../../../components/ui/FeedbackStates';

interface TemplatePreviewPanelProps {
  documentType: DocumentType;
  templateId?: string;
  getUnsavedConfig?: () => unknown;
  autoLoad?: boolean;
}

export const TemplatePreviewPanel: React.FC<TemplatePreviewPanelProps> = ({
  documentType,
  templateId,
  getUnsavedConfig,
  autoLoad = false,
}) => {
  const options = FIXTURE_OPTIONS_BY_TYPE[documentType] || FIXTURE_OPTIONS_BY_TYPE.invoice;
  const [fixtureKey, setFixtureKey] = useState(options[0].key);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const currentUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setFixtureKey(options[0].key);
  }, [documentType, options]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
    };
  }, []);

  const generatePreview = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    try {
      let blob: Blob;
      if (templateId && !getUnsavedConfig) {
        blob = await templateService.previewById(templateId, fixtureKey, controller.signal);
      } else if (getUnsavedConfig) {
        const cfg = getUnsavedConfig();
        blob = await templateService.previewUnsaved(cfg, fixtureKey, controller.signal);
      } else {
        throw new Error('No template source provided for preview.');
      }

      if (controller.signal.aborted) return;

      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(blob);
      currentUrlRef.current = nextUrl;
      setPdfUrl(nextUrl);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to generate synthetic PDF preview.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [fixtureKey, getUnsavedConfig, templateId]);

  useEffect(() => {
    if (autoLoad) {
      void generatePreview();
    }
    // Only auto-load once on mount / fixture switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, templateId, fixtureKey]);

  return (
    <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden flex flex-col">
      <div className="p-4 border-b border-[var(--bm-border)] bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] text-xs font-semibold">
        SYNTHETIC TEMPLATE PREVIEW — NOT AN ISSUED DOCUMENT. Uses dummy data only; zero sequence
        numbers consumed.
      </div>

      <div className="p-4 border-b border-[var(--bm-border)] flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <label
            htmlFor="tpl-preview-fixture"
            className="text-xs font-medium text-[var(--bm-text-secondary)] shrink-0"
          >
            Sample Fixture
          </label>
          <select
            id="tpl-preview-fixture"
            value={fixtureKey}
            onChange={(e) => setFixtureKey(e.target.value)}
            className="flex-1 min-w-0 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-1.5 text-sm text-[var(--bm-text)]"
          >
            {options.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" isLoading={isLoading} onClick={() => void generatePreview()}>
            {pdfUrl ? 'Refresh Preview' : 'Generate Preview'}
          </Button>
          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
            >
              Open Full PDF
            </a>
          )}
        </div>
      </div>

      <div className="p-4 min-h-[420px] flex flex-col bg-[var(--bm-surface-muted)]">
        {error && <ErrorState message={error} onRetry={() => void generatePreview()} />}
        {isLoading ? (
          <LoadingState message="Rendering synthetic A4 PDF preview..." />
        ) : pdfUrl ? (
          <>
            <iframe
              title="Synthetic PDF Template Preview"
              src={pdfUrl}
              className="w-full h-[640px] rounded-lg border border-[var(--bm-border)] bg-white"
            />
            <p className="mt-2 text-xs text-[var(--bm-text-muted)]">
              On some mobile browsers, inline PDF frames may fall back cleanly via &ldquo;Open Full
              PDF&rdquo; above.
            </p>
          </>
        ) : (
          !error && (
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--bm-text-muted)] text-center px-6">
              Select a synthetic fixture and click <strong>Generate Preview</strong> to render the
              canonical server A4 PDF.
            </div>
          )
        )}
      </div>
    </div>
  );
};
