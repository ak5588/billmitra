# BillMitra V2 — Phase 7 Implementation Report

**Date:** 29 December 2026
**Phase:** Phase 7 — Invoice Editor, Draft Management, PDF Preview, Shared PDF.js Viewer & Controlled Issuance
**Status:** **Implemented and build/integration verified; awaiting owner manual browser acceptance.** **`realIssuanceEnabled: false`** remains server-enforced. Phase 8 has not been started.

---

## A. Executive Summary
Implemented an owner-only V2 invoice drafting workspace (`/invoices`, `/invoices/new`, `/invoices/:id/edit`, `/invoices/:id/preview`), four tenant-scoped backend endpoints under `/api/v2/documents`, continuation-page `DRAFT — NOT ISSUED` PDF preview rendering using the business's assigned template, and a shared lazy-loaded local `pdfjs-dist` (`6.5.438`) canvas viewer replacing the native PDF iframe in both Super Admin Template Preview and Business Owner Invoice Draft Preview.

## B. New Files Created
### Client (`client/src/`)
- `components/pdf/PdfCanvasViewer.tsx` (shared lazy-loaded PDF.js viewer w/ local Vite worker, `ResizeObserver`, `IntersectionObserver`, `MAX_DPR = 2`, zoom/fit-width/page nav, dark-mode-safe white paper, full cleanup)
- `features/invoice-drafts/types/index.ts`
- `features/invoice-drafts/services/invoiceDraftService.ts`
- `features/invoice-drafts/components/{CustomerSearch,CatalogItemSearch,QuickCreateCustomerDialog,QuickCreateItemDialog,InvoiceTotalsCard,InvoiceIssueConfirmation}.tsx`
- `features/invoice-drafts/pages/{InvoiceDraftListPage,InvoiceEditorPage,InvoicePreviewPage}.tsx`

### Server (`server/src/`)
- `tests/phase7.test.ts`

### Documentation (`docs/v2/`)
- `INVOICE_EDITOR_DESIGN.md`, `INVOICE_WORKFLOW.md`, `PDF_VIEWER_DESIGN.md`, `PHASE_7_IMPLEMENTATION_REPORT.md`

## C. Existing Files Modified
- **Server:** `domain/rendering/dto/renderDocumentDto.ts`, `domain/rendering/templates/declarative/declarativeRenderer.ts`, `validators/documentValidator.ts`, `services/documentService.ts`, `controllers/documentController.ts`, `routes/v2/documents.ts`
- **Client:** `package.json` / `package-lock.json` (`pdfjs-dist@6.5.438`), `features/templates/components/TemplatePreviewPanel.tsx`, `features/company/services/companyService.ts`, `features/company/components/BusinessWorkspacePage.tsx`, `layouts/BusinessLayout.tsx`, `app/router/AppRouter.tsx`
- **Docs:** `DECISION_REGISTER.md`, `IMPLEMENTATION_STATE.md`, `DEVELOPMENT_ROADMAP.md`, `API_DESIGN_V2.md`, `README.md`

## D. Dependency Added & Justification
- **`pdfjs-dist@6.5.438`** (`client/` only, explicitly approved in Phase 7): eliminates mobile iframe PDF clipping and blank gray panels using one locally bundled Vite worker (`pdf.worker.min.mjs`) and zero runtime CDNs. No second PDF generation engine added.

## E. Actual Routes & API Contracts
- **UI routes (owner-only, lazy):** `/invoices`, `/invoices/new`, `/invoices/:id/edit`, `/invoices/:id/preview` (legacy V1 `features/invoices/` untouched on disk)
- **Server APIs (`/api/v2/documents`):**
  - `GET /config` — approved tax config, invoice defaults, `indiaStates`, `capabilities.realIssuanceEnabled: false` (never leaks hidden profile fields)
  - `GET /` — bounded draft list (`page`, `limit <= 50`, `q`, `status=all|draft|issuance_pending`; excludes `issued`)
  - `POST /calculate` — server-authoritative `INR_LINE_V1` calculation (existing)
  - `POST /` — create draft w/ `Idempotency-Key` (existing)
  - `GET /:id` — load tenant-scoped document (existing)
  - `PATCH /:id` — partial update w/ `expectedRevision` CAS (existing)
  - `DELETE /:id?expectedRevision=N` — safe delete pre-issuance only (existing)
  - `POST /:id/duplicate` — clone eligible `draft` into brand-new draft w/ deterministic derived `lineId`s for idempotent replay; preserves copied snapshots verbatim without refreshing from masters
  - `GET /:id/preview?expectedRevision=N` — rate-limited on-demand PDF preview using assigned invoice template (`private, no-store`, `X-BillMitra-Draft-Preview: 1`, `DRAFT — NOT ISSUED` on every page; zero persistence)
  - `POST /:id/issue` — **remains blocked (`503 REAL_ISSUANCE_DISABLED`)**

## F. Database / Schema Changes
- **None.** Reused existing `documents` collection and indexes (`doc_tenant_type_status_created`, `unique_business_create_idempotency`, etc.). Zero migrations, zero renames, zero deletions.

## G. Bugs Caught & Fixed During Implementation
1. **`duplicateInvoiceDraft` idempotency bug:** Initial random `crypto.randomUUID()` per line changed `computeCanonicalFingerprint` across retries, returning `409 IDEMPOTENCY_CONFLICT` instead of `200 replayed: true` → replaced with deterministic SHA-256 derived `dup-...` line IDs (distinct from source, identical across retries).
2. **`pdfjs-dist@6.5.438` API mismatch:** Removed deprecated `isEvalSupported` init option and used `loadingTask.destroy()` cleanly on unmount/reload.
3. **Client import alignment:** Aligned `UNIT_SUGGESTIONS`, `API_URL`, and `ItemType` imports to existing repository exports.

## H. Build & Bundle-Size Comparison
| Asset | Phase 6 Final | Phase 7 |
|---|---|---|
| Main JS (`index-*.js`) | `282.44 kB` (`87.98 kB` gz) | **`283.42 kB` (`88.22 kB` gz)** (`+0.98 kB`) |
| CSS (`index-*.css`) | `65.06 kB` (`18.78 kB` gz) | `68.13 kB` (`19.21 kB` gz) |
| Lazy `PdfCanvasViewer` | *(iframe)* | `505.80 kB` (`151.88 kB` gz) |
| Lazy `pdf.worker.min.mjs` | *(none)* | `1,271.92 kB` (local worker asset) |
| Lazy `InvoiceDraftListPage` | *(none)* | `9.12 kB` (`2.95 kB` gz) |
| Lazy `InvoiceEditorPage` | *(none)* | `50.80 kB` (`11.31 kB` gz) |
| Lazy `InvoicePreviewPage` | *(none)* | `3.91 kB` (`1.75 kB` gz) |

## I. Verification Summary
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
- `npm --prefix server test` (all Phase 1–7 suites against isolated `*test*` DBs, auto-dropped): **PASS (`52/52` tests across `13/13` suites)**
- Visual PDF QA: inspected `draft-multipage.pdf` pages 1–2 (`DRAFT — NOT ISSUED` blue banner on every page, `DRAFT — NOT ASSIGNED`, repeated dark-navy table header, crisp `₹` glyph)
- Dev DB read-only preservation (`billmitra`): `users: 3, businesses: 2, assets: 3, activity_logs: 23, customers: 2, items: 1, documents: 0, document_sequences: 1, templates: 6, invoices: 0` (exact match to Phase 7 baseline)
- Git hygiene: `git ls-files "server/.env" "server/uploads/*.pdf"` returned **0** tracked files; zero commits/pushes made.

## J. Known Limitations & Remaining Gates
- **`realIssuanceEnabled: false`** remains enforced server-side pending qualified GST statutory review and explicit owner activation.
- **Unsaved-changes blocking:** `beforeunload`, Cancel button, and `Escape` are protected; React Router `BrowserRouter` does not use `useBlocker` (full data-router migration was intentionally avoided per project scope), so clicking sidebar links mid-edit is not blocked in-app without a future router migration.
- **Interactive mobile/desktop browser QA** (especially confirming the previously reported mobile PDF clipping issue is resolved in real Safari/Chrome) has **not** been executed by automation; checklist below is ready for owner verification.

## K. Owner Manual Browser Testing Checklist (Phase 7)
1. Log in as **Business Owner**; verify **Invoices** appears in desktop sidebar, mobile drawer, and mobile bottom nav.
2. Open `/invoices`; confirm empty/existing draft list loads cleanly and **Create Invoice** opens `/invoices/new`.
3. Test `Alt+C` customer search, keyboard Up/Down/Enter selection, and **Quick-create reusable customer** (including duplicate warning confirmation!).
4. Test `Alt+I` item search, type filtering, **Add manual line**, and **Quick-create catalog item**.
5. Edit `Qty` → `Enter` → `Rate` → `Enter` → `Discount` → `Enter` and confirm focus returns smoothly to item search.
6. Verify server-authoritative totals update after a brief debounce (`~320ms`), showing loading/stale state when editing and switching cleanly between GST/non-GST and Place of Supply.
7. Test `F2` Save Draft (confirm URL switches to `/invoices/:id/edit`, revision increments, zero duplicate drafts created, zero invoice numbers assigned).
8. Test `Save & Preview` (confirm `/invoices/:id/preview?rev=N` renders crisp A4 PDF via **PDF.js** with **`DRAFT — NOT ISSUED`** on every page and zoom/fit-width/prev/next controls).
9. Test **mobile (`360px` / `390px`)** editor (editable item cards, no horizontal overflow, keyboard scrolling) and **PDF.js preview** (confirm **no clipping or blank gray panel**, test zoom & orientation change, verify **Open Full PDF** fallback).
10. Re-check **Super Admin → Templates → Preview** on mobile (`360px` / `390px`) to confirm the previously reported mobile PDF clipping issue is fixed by `PdfCanvasViewer`.
11. Test **Duplicate** and **Delete** (with confirmation dialog) on `/invoices`; confirm original draft stays untouched and zero sequences are allocated.
12. Confirm **Controlled Invoice Issuance** card accurately shows `Issuance Disabled` (`realIssuanceEnabled: false`).
13. Verify **Super Admin** cannot access `/invoices` or `/api/v2/documents*` (`403`).
14. Verify Light and Dark themes keep the PDF paper white and readable with strong contrast.
15. Confirm `server/uploads/` gained zero new PDF files after previews.
