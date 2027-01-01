# BillMitra V2 — PDF Print & Download Guide (Phase 10)

## On-Demand PDF Delivery
BillMitra generates PDFs on demand using the existing `pdfmake` renderer (`server/src/services/documentRenderingService.ts`) and serves them over authenticated, tenant-isolated endpoints:

- Drafts: `GET /api/v2/documents/:id/preview?expectedRevision=<rev>&type=<type>`
- Issued historical records: `GET /api/v2/documents/:id/historical-preview?type=<type>`

Both endpoints enforce:
- `Content-Type: application/pdf`
- `Cache-Control: private, no-store`
- `Content-Disposition: inline; filename="<safe-filename>"`
- `X-BillMitra-Filename: <safe-filename>` (exposed via CORS `exposedHeaders`)
- `X-BillMitra-Document-Type: invoice | quotation | challan`

Client fetchers validate both `Content-Type` (`application/pdf`) and the `%PDF-` magic header before rendering, printing, downloading, or sharing.

## Standardized Safe Filenames
Implemented in `server/src/domain/documents/actions/documentDistribution.ts` and mirrored in `client/src/features/document-actions/utils/documentFilename.ts`:

- **Issued Invoice:** `Invoice-INV-26-27-00001.pdf`
- **Issued Quotation:** `Quotation-QTN-26-27-00012.pdf`
- **Issued Delivery Challan:** `Challan-DC-26-27-00004.pdf`
- **Draft / Unissued:** `Invoice-DRAFT-YYYY-MM-DD-r<revision>.pdf` (never exposes pending reserved numbers or fabricates official numbers)

Sanitization strips path traversal (`..`), slashes, backslashes, CRLF, control characters, quotes, and reserved filesystem characters, bounding the base name to 110 characters before `.pdf`.

## Native Browser A4 Printing
`printPdfBlob(objectUrl)` creates a hidden same-origin `<iframe>` pointing directly to the PDF Blob URL and calls `contentWindow.focus(); contentWindow.print();`.

- Prints the authoritative A4 PDF bytes, **never** the React UI, navigation bars, dark-mode chrome, or canvas screenshots.
- Cleans up the iframe on `afterprint` or after a safe 60-second spooler grace period.
- If the browser blocks embedded PDF printing or times out after 8 seconds, returns `fallback_required` and exposes an **Open PDF in New Tab** link.
- Status copy stays honest: *"Print dialog opened. Choose A4 paper size and 100% / Actual Size if prompted. Completion is handled by your browser."*

## Direct Device Download
`downloadPdfBlob(blob, filename)` creates a short-lived Object URL, triggers a hidden `<a download="<filename>" rel="noopener noreferrer">` click, removes the element immediately, and revokes the Object URL after 10 seconds so browsers complete streaming.

Status copy stays honest: *"PDF download started (`<filename>`). Check your browser downloads folder."*

## Scoped Keyboard Shortcuts
On `DocumentActionBar` instances (preview and details pages):
- `Alt+P` — Print PDF
- `Alt+D` — Download PDF

Shortcuts are strictly ignored when:
- Focus is inside `<input>`, `<textarea>`, `<select>`, `contentEditable`, or an open `[role="dialog"]`
- Another modifier (`Ctrl`, `Meta`, `Shift`) is held or the key is repeating
- An action is currently busy or the action is ineligible (`issuance_pending`)
