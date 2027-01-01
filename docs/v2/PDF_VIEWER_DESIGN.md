# BillMitra V2 — Shared PDF.js Viewer Design (Phase 7)

**Component:** `client/src/components/pdf/PdfCanvasViewer.tsx`
**Dependency:** `pdfjs-dist` (bundled locally via Vite; **no CDN**, **no external viewer**, **no second PDF generation engine**).

---

## 1. Why Replaced Native `<iframe>`
The owner previously reported mobile PDF preview clipping and excessive blank gray space with the native browser `<iframe>`. Replacing it with a shared local PDF.js canvas viewer solves mobile fit-to-width rendering consistently across desktop and mobile while keeping **one** canonical server-generated PDF.

Reused in:
1. Super Admin template preview (`client/src/features/templates/components/TemplatePreviewPanel.tsx`)
2. Business Owner invoice draft preview (`client/src/features/invoice-drafts/pages/InvoicePreviewPage.tsx`)
3. Quotation & Delivery Challan draft previews (`QuotationPreviewPage.tsx`, `ChallanPreviewPage.tsx`)
4. Historical / unified document preview (`HistoricalDocumentPreviewPage.tsx`)

*(Phase 10 note: All four owner preview pages now pair `PdfCanvasViewer` with `DocumentActionBar` and seed the loaded PDF Blob/bytes into `useDocumentActions` so Print, Download, and Share reuse memory with zero duplicate server renders.)*

## 2. Worker Bundling & Lazy Loading
- Local worker configured via Vite asset import:
  ```ts
  import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  ```
- `PdfCanvasViewer` is loaded exclusively via `React.lazy(() => import('.../PdfCanvasViewer'))` so `pdfjs-dist` and its worker never bloat the initial application startup bundle.
- Configured with `pdfjs-dist@6.5.438` (`useSystemFonts: true`, no scripting/eval enabled, local Vite worker URL).

## 3. Responsiveness, Performance & Cleanup
- **Fit-to-width initial mode:** Measures container width via `ResizeObserver` and preserves natural A4 page aspect ratio with zero unintended horizontal page overflow.
- **Controls:** Zoom Out (`50%` min), Zoom In (`250%` max), Fit Width reset, Prev/Next page jump, page indicator (`X / Y`), and **Open Full PDF** fallback link.
- **Dark mode safety:** PDF paper canvas always renders crisp white (`#FFFFFF`) even when BillMitra UI is in dark mode.
- **Memory & task hygiene:**
  - Bounded DPR scaling (`MAX_DPR = 2`).
  - Incremental visible-page rendering via `IntersectionObserver` (`rootMargin: '300px 0px'`; first 2 pages eager).
  - Cancels active `RenderTask` on resize/zoom/unmount and guards page renders with monotonic `renderSeqRef` against Strict Mode / rapid-resize races.
  - Destroys `PDFDocumentLoadingTask` (`loadingTask.destroy()`) on reload/unmount.
  - Disconnects `ResizeObserver` & `IntersectionObserver` and revokes `URL.createObjectURL` blobs on unmount.
  - Clones `ArrayBuffer` before passing to PDF.js worker so parent buffers are never detached.
