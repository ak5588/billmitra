import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from '../ui/Button';
import { ErrorState, LoadingState } from '../ui/FeedbackStates';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_DPR = 2;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

interface PdfCanvasViewerProps {
  /** Raw PDF bytes fetched via authenticated no-store API. */
  pdfData: ArrayBuffer | null;
  /** Optional fallback Blob URL for opening in native browser PDF viewer. */
  fallbackUrl?: string | null;
  title?: string;
  onRetry?: () => void;
}

interface PageMeta {
  pageNumber: number;
  width: number;
  height: number;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  meta: PageMeta;
  targetWidthPx: number;
  onVisible?: (pageNum: number) => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  meta,
  targetWidthPx,
  onVisible,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(meta.pageNumber <= 2);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const renderSeqRef = useRef(0);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            onVisible?.(meta.pageNumber);
          }
        }
      },
      { rootMargin: '300px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [meta.pageNumber, onVisible]);

  const aspectRatio = meta.width > 0 ? meta.height / meta.width : 1.414;
  const displayWidth = Math.max(120, Math.floor(targetWidthPx));
  const displayHeight = Math.max(120, Math.floor(displayWidth * aspectRatio));

  useEffect(() => {
    if (!inView) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    const seq = ++renderSeqRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    (async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        const page = await pdfDoc.getPage(meta.pageNumber);
        if (cancelled || seq !== renderSeqRef.current) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = (displayWidth / baseViewport.width) * dpr;
        const viewport = page.getViewport({ scale });

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${displayHeight}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled || seq !== renderSeqRef.current) return;

        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          background: '#FFFFFF',
        });
        renderTaskRef.current = task;
        await task.promise;
        if (seq === renderSeqRef.current) {
          renderTaskRef.current = null;
        }
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
        if (!cancelled) {
          console.error('[pdf-viewer] Page render failed:', meta.pageNumber, err);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [displayHeight, displayWidth, inView, meta.pageNumber, pdfDoc]);

  return (
    <div
      ref={wrapperRef}
      data-page-number={meta.pageNumber}
      style={{ width: `${displayWidth}px`, minHeight: `${displayHeight}px` }}
      className="mx-auto bg-white shadow-md rounded border border-slate-200 overflow-hidden shrink-0"
      aria-label={`Page ${meta.pageNumber}`}
    >
      {inView ? (
        <canvas ref={canvasRef} className="block" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
          Page {meta.pageNumber}
        </div>
      )}
    </div>
  );
};

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  pdfData,
  fallbackUrl,
  title = 'PDF Document Preview',
  onRetry,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageMeta[]>([]);
  const [activePage, setActivePage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(0, el.clientWidth - 16);
      setContainerWidth(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!pdfData) {
      setPdfDoc(null);
      setPages([]);
      setLoadError(null);
      return;
    }

    let destroyed = false;
    // Clone bytes so pdf.js worker transfer cannot detach parent ArrayBuffer.
    const bytesCopy = new Uint8Array(pdfData.slice(0));
    const loadingTask = pdfjsLib.getDocument({
      data: bytesCopy,
      useSystemFonts: true,
    });

    setIsLoading(true);
    setLoadError(null);
    setActivePage(1);
    setZoom(1);

    loadingTask.promise
      .then(async (doc) => {
        if (destroyed) {
          return;
        }
        const pageMetas: PageMeta[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p);
          if (destroyed) return;
          const vp = page.getViewport({ scale: 1 });
          pageMetas.push({ pageNumber: p, width: vp.width, height: vp.height });
        }
        if (destroyed) return;
        setPdfDoc(doc);
        setPages(pageMetas);
      })
      .catch((err) => {
        if (!destroyed) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to render this PDF in the browser.'
          );
        }
      })
      .finally(() => {
        if (!destroyed) {
          setIsLoading(false);
        }
      });

    return () => {
      destroyed = true;
      void loadingTask.destroy();
      setPdfDoc(null);
    };
  }, [pdfData]);

  const scrollToPage = useCallback((pageNum: number) => {
    const clamped = Math.max(1, Math.min(pageNum, pages.length || 1));
    setActivePage(clamped);
    const el = containerRef.current?.querySelector(`[data-page-number="${clamped}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [pages.length]);

  const baseFitWidth =
    containerWidth > 0
      ? Math.min(containerWidth, 880)
      : 320;
  const targetPageWidth = Math.max(160, Math.floor(baseFitWidth * zoom));

  return (
    <div className="flex flex-col w-full min-w-0" aria-label={title}>
      {/* Compact viewer toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--bm-border)] bg-[var(--bm-surface)] text-xs">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM || !pdfDoc}
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100))}
          >
            &minus;
          </Button>
          <span className="min-w-[44px] text-center font-mono text-[var(--bm-text-secondary)]">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM || !pdfDoc}
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100))}
          >
            +
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!pdfDoc || zoom === 1}
            onClick={() => setZoom(1)}
          >
            Fit Width
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {pages.length > 0 && (
            <div className="flex items-center gap-1 text-[var(--bm-text-secondary)]">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Previous page"
                disabled={activePage <= 1}
                onClick={() => scrollToPage(activePage - 1)}
              >
                Prev
              </Button>
              <span className="font-mono whitespace-nowrap">
                {activePage} / {pages.length}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Next page"
                disabled={activePage >= pages.length}
                onClick={() => scrollToPage(activePage + 1)}
              >
                Next
              </Button>
            </div>
          )}
          {fallbackUrl && (
            <a
              href={fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-2.5 py-1.5 rounded-lg font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)] whitespace-nowrap"
            >
              Open Full PDF
            </a>
          )}
        </div>
      </div>

      {/* Scrollable paper viewport (keeps paper white even in app dark mode) */}
      <div
        ref={containerRef}
        className={`w-full min-h-[320px] max-h-[75vh] overflow-y-auto p-2 sm:p-4 bg-[var(--bm-surface-muted)] space-y-4 ${
          zoom > 1 ? 'overflow-x-auto' : 'overflow-x-hidden'
        }`}
      >
        {isLoading ? (
          <LoadingState message="Rendering PDF pages..." />
        ) : loadError ? (
          <div className="space-y-3 p-4">
            <ErrorState message={loadError} onRetry={onRetry} />
            {fallbackUrl && (
              <div className="text-center">
                <a
                  href={fallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[var(--bm-primary)] hover:underline"
                >
                  Open PDF in browser viewer instead
                </a>
              </div>
            )}
          </div>
        ) : pdfDoc && pages.length > 0 ? (
          pages.map((meta) => (
            <PdfPageCanvas
              key={meta.pageNumber}
              pdfDoc={pdfDoc}
              meta={meta}
              targetWidthPx={targetPageWidth}
              onVisible={setActivePage}
            />
          ))
        ) : (
          <div className="flex items-center justify-center min-h-[260px] text-sm text-[var(--bm-text-muted)] text-center px-4">
            No PDF loaded yet.
          </div>
        )}
      </div>
    </div>
  );
};

export default PdfCanvasViewer;
