# BillMitra V2 — Phase 9 Final Reliability Verification Report

**Date:** 31 December 2026
**Status:** Final reliability verification complete (`67/67` automated tests passing across `20/20` suites, `typecheck` PASS, `build` PASS, **live `billmitra` DB freshly verified read-only**). **Awaiting owner manual browser QA acceptance. Do not start Phase 10 until explicitly authorized.**
**Real Issuance Status:** Strictly **disabled (`realIssuanceEnabled: false`, HTTP `503 REAL_ISSUANCE_DISABLED`)** for GST invoices, non-GST invoices, quotations, and delivery challans. Qualified GST/Rule 55 statutory review remains **pending**.

---

## 1. Confirmed Issues Found & Fixed

| # | Area | Root Cause / Confirmed Defect | Fix Implemented |
|---|---|---|---|
| 1 | **Shallow historical snapshot validation** | `renderHistoricalDocumentPdf` in `server/src/services/documentHistoryService.ts` verified top-level existence of `documentNumber`, `documentDate`, `financialYear`, `issuerSnapshot.companyName`, `templateVersionId`, `calculationVersion`, and `totals`, but did not validate `documentDate` calendar validity, `financialYear` format, non-empty `lines`, `customerSnapshot`, `calculationVersion` vs document `type`, or required GST fields (`issuerSnapshot.gstin`, `placeOfSupplyCode`, `supplyKind`). | Added strict per-type fail-closed checks (`409 HISTORICAL_SNAPSHOT_INCOMPLETE`) while preserving legitimate optional cases (quantity-only challans with `valuationStatus: 'none'` and `totalDeclaredValuePaise: null`, optional branding). Never fabricates or substitutes current company/master data. |
| 2 | **TypeScript narrowing after added guards** | Strict `tsc` flagged `doc.templateVersionId` and `doc.documentNumber` inside the widened conditional check. | Captured narrowed local constants `capturedDocNumber` and `capturedTemplateVersionId` after the guard. |

*(Audit confirmed NO defects in `deriveDocumentActions`, `duplicateInvoiceDraft` post-config-change idempotent replay, `useDocumentHistory` stale-request/pagination reset logic, pending-record secret sanitization, `doc_tenant_history_*` index usage, or `documentDate` exclusion of unissued drafts.)*

---

## 2. Live Development Database Verification & Fresh Legacy Audit

The local Windows `MongoDB` service is now **`Running`**. Read-only verification of `mongodb://127.0.0.1:27017/billmitra` returned:

| Collection | Phase 8 Baseline (29 Dec) | Live Count (31 Dec) | Status |
|---|---:|---:|---|
| `users` | 3 | **3** | Unchanged |
| `businesses` | 2 | **2** | Unchanged |
| `assets` | 3 | **3** | Unchanged |
| `activity_logs` | 23 | **23** | Unchanged |
| `customers` | 2 | **2** | Unchanged |
| `items` | 1 | **1** | Unchanged |
| `documents` | 2 | **3** | **+1 new invoice draft** (`6b3692570346b0e0cc4e46e1`, rev `0`, unnumbered) from owner manual testing; both prior drafts (`6b33c4d1a62043403ef4a743`, `6b33ee1bfec167e911a02531`) intact. |
| `document_sequences` | 1 | **1** | `invoice` / FY `26-27` / prefix `INV` / `startingNumber: 1` / **`lastAllocated: 0`** / `configLocked: false` / `hasPending: false` (untouched). |
| `templates` | 6 | **6** | Unchanged |
| `invoices` (legacy V1) | 0 | **0** | **Freshly verified — zero eligible legacy V1 records exist.** |

- **Additive indexes confirmed live on `billmitra.documents`:** `doc_tenant_history_updated`, `doc_tenant_history_created`, `doc_tenant_history_doc_date`.
- **Legacy migration decision:** Confirmed **`invoices: 0` live** — no migration framework created and no migration executed. Legacy routes (`server/src/routes/invoice.ts`) remain disabled (`403 LEGACY_MODULE_DISABLED`).
- **Original trial PDFs (`server/uploads/`):** All 3 files intact with unchanged SHA-256 hashes; `git ls-files "server/.env" "server/uploads/*.pdf"` empty.

---

## 3. Historical Rendering, Index Plans & Duplication Verification

- **6 isolated issued fixture types verified via HTTP `GET /api/v2/documents/:id/historical-preview` (`200`, `%PDF-`, `X-BillMitra-Historical-Render: 1`):**
  - GST invoice, Non-GST invoice, Quotation, Quantity-only challan, Fully valued challan, Partially valued challan (explicit `'0'` vs `null`).
  - Visually inspected rendered page images for `issued_nongst_invoice.pdf`, `issued_quotation.pdf`, and `issued_partial_challan.pdf` (plus prior 1p & 2p issued GST invoices): zero draft banners, exact captured numbers/dates/totals/labels. Temp scratch PDFs deleted afterward.
- **Negative snapshot & security checks (`phase9-reliability.test.ts`):**
  - Empty `lines`, invalid `documentDate` (`2025-02-29`), missing GST `issuerSnapshot.gstin`, wrong `calculationVersion` (`CHALLAN_VAL_V1` on invoice) → `409 HISTORICAL_SNAPSHOT_INCOMPLETE`.
  - Template type mismatch → `409 TEMPLATE_TYPE_MISMATCH`; missing captured template → `404 TEMPLATE_NOT_FOUND`; unsupported `rendererVersion: 99` → `409 RENDERER_NOT_FOUND`.
  - Cross-business `brandingAssetIds.logoAssetId` strictly resolves to `null` (never leaks foreign logo or substitutes current logo).
- **MongoDB `.explain('executionStats')`:** Verified `IXSCAN` winning plans (no `COLLSCAN`) for `updatedAt`, `createdAt`, and `documentDate` history sorts/filters.
  - *Honest scalability note:* Leading-wildcard/infix regex search on `documentNumber` / `customerSnapshot.name` scans tenant-scoped index/collection rows once a single business grows very large (acceptable for small-business pilot scale; dedicated search indexing deferred until measured need).
- **Draft-with-intent & Duplication Reliability:**
  - Draft carrying `issuanceState` returns `view: true` only; `DELETE` and `duplicate` return `409`.
  - Issued `quotation` and partially valued `challan` duplicate cleanly into independent drafts preserving metadata and `null` vs `'0'` valuation distinctions.
  - Retrying an **already-succeeded** issued quotation duplication `Idempotency-Key` **after** disabling `gst` on the business replays `200 { replayed: true }` without creating a second draft.
  - India `Asia/Kolkata` boundary verified (`2026-03-31T18:29:59Z` → FY `25-26` vs `2026-03-31T18:30:00Z` → FY `26-27`), disjoint FY/date intersection returns `0` rows, and `status=draft&dateField=documentDate` returns `0` rows.

---

## 4. Verification Results (Exact Final Source State)

- `npm run typecheck` (client + server strict TS): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - Main JS: `347.70 kB` (`108.35 kB` gz), unchanged from Phase 9 implementation build (server-only fixes).
  - Lazy chunks: `DocumentHistoryPage` `15.31 kB` (`4.66 kB` gz), `DocumentDetailsPage` `14.53 kB` (`3.58 kB` gz), `HistoricalDocumentPreviewPage` `3.68 kB` (`1.68 kB` gz), `PdfCanvasViewer` `505.88 kB` (`151.91 kB` gz).
- `npm --prefix server test` (isolated `*test*` DBs, auto-dropped): **PASS — `67/67` tests across `20/20` suites, `0` failures** (`24.03s`), including new [phase9-reliability.test.ts](../../server/src/tests/phase9-reliability.test.ts).
- **Real issuance gate:** `realIssuanceEnabled: false` hardcoded (`503 REAL_ISSUANCE_DISABLED` across GST invoice, non-GST invoice, quotation, and challan).
- **No commits or pushes made.**

---

## 5. Remaining Limitations & Owner Acceptance Checklist

- **No automated browser/Playwright E2E suite** is installed; live interactive browser QA must be performed by the owner (checklist in [PHASE_9_IMPLEMENTATION_REPORT.md](PHASE_9_IMPLEMENTATION_REPORT.md)).
- Dedicated TypeScript `code_renderer` templates exist only for `invoice` (`industrial-invoice@v1`); `quotation` and `challan` use verified `declarative-layout@v1`.
- Phase 8 manual browser QA confirmation has not yet been explicitly recorded; verify Phase 8 unsaved-changes blocking alongside Phase 9 history navigation before approving Phase 10.
- **Note on PDF footer wording:** Starter `quotation-standard` / `challan-standard` footer strings still say `"preview foundation"` from Phase 6 `defaultConfigs.ts` (left unchanged intentionally so existing template `configHash` values remain intact; editable by Super Admin in new template versions when ready).
