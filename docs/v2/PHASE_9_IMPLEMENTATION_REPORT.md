# BillMitra V2 — Phase 9 Implementation Report
## Unified Document History, Historical Rendering & Legacy Data Management

**Date:** 31 December 2026
**Status:** Implemented and automated/PDF-QA verified locally (`65/65` tests across `19/19` suites, `typecheck` PASS, `build` PASS). **Awaiting owner manual browser QA. Phase 10 is NOT started / NOT authorized.**
**Real Issuance Status:** Strictly **disabled (`realIssuanceEnabled: false`, HTTP `503 REAL_ISSUANCE_DISABLED`)** for GST invoices, non-GST invoices, quotations, and delivery challans.

---

## Summary of Changes

### Server
- **Additive History Indexes:** [Document.ts](../../server/src/models/Document.ts) — added `doc_tenant_history_updated`, `doc_tenant_history_created`, and partial `doc_tenant_history_doc_date`. Zero renames, zero destructive changes.
- **History Validator:** [documentValidator.ts](../../server/src/validators/documentValidator.ts) — added `validateHistoryQuery` with strict allowlists (`type`, `status`, `dateField`, `sort`), leap-year/calendar validation, reversed date-range rejection, consecutive `YY-YY` financial-year validation, bounded `q` (`<= 100` chars), and strict integer `page` (`>= 1`) / `limit` (`1..50`).
- **History, Detail Policy & Historical Rendering Service:** NEW [documentHistoryService.ts](../../server/src/services/documentHistoryService.ts) — `deriveDocumentActions`, `listDocumentHistory` (minimal summary projection, escaped regex on `documentNumber` & immutable `customerSnapshot.name`, India `+05:30` half-open date intervals, `documentDate` strictly excluding unissued records, challan `grandTotalPaise: null`), `getDocumentDetailWithActions` (strips internal pending reservation/idempotency secrets), and `renderHistoricalDocumentPdf` (fail-closed snapshot completeness check, direct captured `templateVersionId` incl. retired versions, tenant-scoped `brandingAssetIds`, zero PDF persistence, zero sequence mutation).
- **Issued-Document Duplication:** [documentService.ts](../../server/src/services/documentService.ts) — extended `duplicateInvoiceDraft` to allow eligible `issued` records (still blocking `issuance_pending`), generating independent document & `dup-...` line identities, validating against current business tax rules, and leaving the source document immutable.
- **Controllers & Routes:** [documentController.ts](../../server/src/controllers/documentController.ts) and [documents.ts](../../server/src/routes/v2/documents.ts) — registered `GET /api/v2/documents/history` strictly **before** `/:id`, plus `GET /api/v2/documents/:id/details` and `GET /api/v2/documents/:id/historical-preview` (`previewRateLimit`, `private, no-store`, `X-BillMitra-Historical-Render: 1`, `X-BillMitra-Template-Version`). Existing `GET /api/v2/documents` draft-list endpoint preserved untouched.

### Client (New Feature: `client/src/features/document-history/`)
- `types/index.ts`, `services/documentHistoryService.ts`, `hooks/useDocumentHistory.ts` (URL-synced state, debounced search, `AbortController` stale-request guard).
- `components/`: `DocumentBadges.tsx`, `DocumentSummaryCell.tsx`, `DocumentHistoryActions.tsx`, `DocumentHistoryFilters.tsx`, `DocumentHistoryTable.tsx`, `DocumentHistoryCard.tsx`.
- `pages/`: `DocumentHistoryPage.tsx` (`/documents/history`), `DocumentDetailsPage.tsx` (`/documents/history/:id`), `HistoricalDocumentPreviewPage.tsx` (`/documents/history/:id/preview` — reuses shared lazy `PdfCanvasViewer`).
- **Routing & Navigation:** Wired into `AppRouter.tsx`, `RouteGuards.tsx` (`getSafeInternalRedirect`), `BusinessLayout.tsx` (desktop sidebar & mobile drawer; **4-item mobile bottom nav unchanged**), and `BusinessWorkspacePage.tsx`.

### Tests & QA
- NEW [phase9.test.ts](../../server/src/tests/phase9.test.ts) — covers unified history, filters, escaped regex search on renamed/archived customer snapshot, FY/date boundary (`2026-04-01 IST`), leap year, invalid pagination, draft-list compatibility, pending-record secret sanitization, cross-type/cross-business/Super Admin isolation, E2E historical PDF rendering after V2 reassignment + V1 retirement + logo/master mutation, incomplete snapshot `409`, draft/pending rejection on `/historical-preview`, concurrent idempotent duplication of issued doc, incompatible tax mode `403`, zero sequence mutation, zero files written to `server/uploads/`, and `503 REAL_ISSUANCE_DISABLED`.
- Visual QA inspected 2 issued historical GST invoice PDFs (1-page & 2-page continuation): zero draft/preview banner, exact captured issuer/buyer/number/date/totals/bank details/terms, repeated table header on page 2. Temp QA files & scratch `mongod` removed afterward.

## Verification Summary
- `npm run typecheck` (client + server strict TS): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - Main JS: `347.70 kB` (`108.35 kB` gz) vs Phase 8 Final `346.57 kB` (`108.07 kB` gz) (`+0.28 kB` gz!)
  - Lazy chunks: `DocumentHistoryPage` `15.31 kB` (`4.66 kB` gz), `DocumentDetailsPage` `14.53 kB` (`3.58 kB` gz), `HistoricalDocumentPreviewPage` `3.68 kB` (`1.68 kB` gz), `DocumentBadges` `1.67 kB` (`0.82 kB` gz).
- `npm --prefix server test` (isolated scratch `mongod`, zero dev DB access): **PASS — `65/65` tests across `19/19` suites, `0` failures** (`47.92s`).
- **Legacy V1 & Uploads Preservation:** See [LEGACY_DATA_AUDIT.md](LEGACY_DATA_AUDIT.md). All 3 original trial PDFs intact with recorded SHA-256 hashes; Windows service `MongoDB` was `Stopped` (`Manual`, elevation required) so live dev DB `billmitra` was **not** opened or modified in this session.
- **Dependencies added:** **None** (0 client, 0 server).

## Owner Manual Browser QA Checklist
1. Verify **Document History** appears in Business Owner desktop sidebar and mobile drawer (not in Super Admin, not crowding mobile bottom nav).
2. Filter by Type (`Invoice`, `Quotation`, `Delivery Challan`), Status (`Draft`, `Pending`, `Issued`), Search (number / customer name incl. special chars), Date Field (`Updated`, `Created`, `Official Issuance Date`), FY, and From/To dates; verify reversed date range surfaces an error and Reset clears filters.
3. Click **View** on a draft, confirm filter state is preserved when clicking **Back to Document History**, and test browser Back/Forward.
4. Confirm challan rows show `Quantity Only` / `Total Declared Value` / `Valued subtotal (X/Y)` — never `₹0.00` invoice totals.
5. Verify responsive layouts at `360px`, `390px`, `768px`, `1024px`, `1440px` in light & dark modes, plus **Resume/Edit**, **Duplicate**, **Preview**, and **Delete** (draft only).
6. Note: Phase 8 manual browser acceptance has not yet been explicitly recorded; verify unsaved-changes blocking across sidebar/drawer/bottom-nav/Logout during the same pass.
