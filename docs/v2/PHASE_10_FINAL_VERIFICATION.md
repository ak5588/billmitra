# BillMitra V2 — Phase 10 Final Reliability Verification Report

**Date:** 31 December 2026
**Scope:** Audit of Phase 10 document actions, **Save & Preview** workflow, completion/issuance architecture, and preparation of the Phase 10.1 plan.
**Status:** **Verified (clean full suite `77/77` across `22/22` suites). Awaiting owner manual browser QA and Phase 10.1 plan decision.**
**Real Issuance Gate:** `realIssuanceEnabled: false` strictly enforced (`503 REAL_ISSUANCE_DISABLED`) for GST invoices, non-GST invoices, quotations, and delivery challans.

---

## 1. Why the Owner Saw Only `Cancel`, `Save Draft`, and `Save & Preview`
This is **by design** on the editor routes (`/invoices/new`, `/invoices/:id/edit`, `/quotations/:id/edit`, `/challans/:id/edit`):
1. **Unsaved editor forms** intentionally show only `Cancel`, `Save Draft`, and `Save & Preview` so unsaved form data is never printed, downloaded, or shared.
2. **Print, Download, WhatsApp, and Email** live on:
   - Dedicated preview pages: `/invoices/:id/preview`, `/quotations/:id/preview`, `/challans/:id/preview`, `/documents/history/:id/preview`
   - Document details page: `/documents/history/:id`
   - Unified Document History (`/documents/history`) inside each row/card's **3-dot `⋮` overflow menu** (`DocumentActionMenu`).
3. **Complete Invoice / Quotation / Challan** does **not** exist in the UI yet because `server/src/app.ts` hardcodes `realIssuanceEnabled: false` and `documentIssuanceService.ts` blocks non-invoice document types (`403 DOCUMENT_TYPE_NOT_ENABLED`). See [PHASE_10_1_IMPLEMENTATION_PLAN.md](PHASE_10_1_IMPLEMENTATION_PLAN.md).

---

## 2. Phase 10 Action & Eligibility Audit Results
| Check | Result | Evidence |
| :--- | :--- | :--- |
| Draft actions independent of `realIssuanceEnabled` | **PASS** | `renderInvoiceDraftPreviewPdf` (`documentService.ts`) and `deriveDocumentActions` (`documentHistoryService.ts`) never read `realIssuanceEnabled`. Unreserved drafts return `print: true, download: true, share: true`. |
| Draft PDF mandatory watermark on every page | **PASS** | `renderDto.isDraftPreview = true; renderDto.draftBannerText = 'DRAFT — NOT ISSUED';` rendered inside pdfmake `header()` (`declarativeRenderer.ts`). |
| Draft external-share confirmation gate | **PASS** | `DocumentShareDialog.tsx` disables native Prepare/Share and `wa.me` / `mailto:` actions until the explicit confirmation checkbox is checked. |
| `Save & Preview` navigates with exact saved revision | **PASS** | `InvoiceEditorPage`, `QuotationEditorPage`, and `ChallanEditorPage` navigate to `/:type/:id/preview?rev=${saved.revision}` after save succeeds. |
| `issuance_pending` & draft-with-intent lock | **PASS** | `deriveDocumentActions` returns `print: false, download: false, share: false`; both PDF endpoints reject with `409`. |
| Duplicate click & request-abort hygiene | **PASS** | `useDocumentActions.ts` guards with synchronous `busyRef`, aborts in-flight requests on target change/unmount, and revokes Object URLs. |
| Scoped keyboard shortcuts | **PASS** | `Alt+P` / `Alt+D` on `DocumentActionBar` ignored inside inputs/textareas/selects/`contentEditable`/dialogs, during key repeat, or when busy/ineligible. |
| Zero public links / zero persistent PDFs | **PASS** | All PDF routes require authenticated `business_owner` cookie + `Cache-Control: private, no-store`; zero files written to `server/uploads/`. |

---

## 3. Defects Found & Targeted Fixes Applied
1. **Stale PDF cache on Refresh Preview (`client/src/features/document-actions/hooks/useDocumentActions.ts`) — FIXED:**
   - Previously, `useDocumentActions` skipped updating `cachedRef.current` whenever `initialArtifact.cacheKey === cachedRef.current.cacheKey`. Clicking **Refresh Preview** without changing the revision left Print, Download, and Share holding the previous PDF Blob.
   - **Fix:** Also compare `cachedRef.current.blob === initialArtifact.blob` so any refreshed preview immediately replaces the cached Blob/Object URL.
2. **Action discoverability gap (`InvoiceIssueConfirmation.tsx`, `QuotationEditorPage.tsx`, `ChallanEditorPage.tsx`, `DocumentActionMenu.tsx`) — FIXED:**
   - Added concise instructions directing owners from all 3 editors to **Save & Preview** (or **Document History**) for Print, Download PDF, WhatsApp, and Email.
   - Added `title="Print, Download PDF, WhatsApp & Email"` tooltip to the `⋮` overflow menu trigger on Document History rows/cards.
3. **Stale Phase 10 error text (`server/src/services/documentService.ts`) — FIXED:**
   - Updated the `409 DOCUMENT_ALREADY_ISSUED` draft-preview message to direct users to the existing **Historical PDF** view rather than saying issued downloads belong to a future phase.

---

## 4. Document Completion Architecture Audit
- **Invoice issuance engine:** Fully implemented as a standalone-MongoDB-safe 5-stage state machine in `server/src/services/documentIssuanceService.ts` (`draft -> issuance_pending -> issued`, `sequenceVersion` CAS fencing, positive-evidence reservation cleanup, immutable `issuerSnapshot` / `brandingAssetIds` / `templateVersionId`, `issueIdempotencyKey` + `issueRequestFingerprint`).
- **What blocks Complete Invoice:** `realIssuanceEnabled: false` hardcoded in `server/src/app.ts` (`503 REAL_ISSUANCE_DISABLED`) + informational-only `InvoiceIssueConfirmation.tsx`.
- **Quotation & Challan completion:** Blocked inside `issueDocument` (`if (doc.type !== 'invoice') throw HttpError(403, ..., 'DOCUMENT_TYPE_NOT_ENABLED')`). Independent `DocumentSequence` support (`INV`, `QT`, `DC`) already exists, but **delivery challans** require a dedicated `CHALLAN_VAL_V1` finalization branch (no GST/discounts, optional declared valuation).
- **Full proposal:** [PHASE_10_1_IMPLEMENTATION_PLAN.md](PHASE_10_1_IMPLEMENTATION_PLAN.md).

---

## 5. Clean Full-Suite Verification (31 December 2026)
Single uninterrupted chained run against the final source state:
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - `index-DXCZ7FHl.js`: `349.83 kB` / `108.94 kB` gz
  - `DocumentActionBar-N_-059jy.js`: `5.65 kB` / `2.10 kB` gz
  - `DocumentShareDialog-BjZ93jLp.js`: `22.83 kB` / `7.34 kB` gz
  - `InvoiceIssueConfirmation-BidJQdim.js`: `1.72 kB` / `0.82 kB` gz
  - `PdfCanvasViewer-DFNbRc8E.js`: `505.88 kB` / `151.91 kB` gz
- `npm --prefix server test` (isolated test DBs): **`77/77` PASS across `22/22` suites, `0` failed, `0` cancelled, `0` skipped** (`20.8s`).
- **`server/uploads/` integrity:** `.gitkeep` + exact 3 untouched legacy PDFs with unchanged SHA-256 hashes:
  - `invoice-691f59d9ca840948fd18b6fb.pdf` (`55410 B`, `BE0C8BC3...F25FA9`)
  - `invoice-691f59dcca840948fd18b6fe.pdf` (`55410 B`, `0D7F8102...DB2728B`)
  - `invoice-691f5a24ca840948fd18b706.pdf` (`56790 B`, `BE6629E5...7D7C0`)
- **Live `billmitra` DB (read-only):** `users: 3, businesses: 2, assets: 3, activity_logs: 23, customers: 2, items: 1, documents: 3` (all unnumbered drafts), `document_sequences: 1` (`26-27`/`INV`, `lastAllocated: 0`, `pendingReservation: null`), `templates: 6`, `invoices: 0`.
- **No Phase 10.1 code implemented; `realIssuanceEnabled: false` preserved; Phase 11 not started.**
