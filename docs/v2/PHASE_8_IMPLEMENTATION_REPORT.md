# Phase 8 Implementation Report — Quotation & Delivery Challan Management

**Date:** 29 December 2026
**Status:** Implemented and automated-verified locally. Awaiting owner manual browser QA. **Do not proceed to Phase 9 until authorized. Real document issuance remains strictly disabled (`realIssuanceEnabled: false`) for all document types and tax modes.**

## 1. Summary of Changes
### Server
- Added pure quantity-first challan valuation engine: `server/src/domain/documents/calculation/calculateChallan.ts` (`CHALLAN_VAL_V1`, `decimal.js`, `ROUND_HALF_UP`, distinguishing missing `null` from explicit `'0'`, computing `none | partial | complete` summary).
- Extended `server/src/types/document.ts` & additive schema fields in `server/src/models/Document.ts` (`declaredUnitValue: null`, `declaredLineValuePaise: null` on `documentLineSchema`).
- Extended `server/src/validators/documentValidator.ts` (`invoice | quotation | challan` enabled, `validateTypeDetails`, `validateOptionalDateOnly`, `assertLineCompatibilityForType`, `?type=` on `config`/`list`/`get`/`duplicate`/`preview`/`delete`).
- Extended `server/src/services/documentService.ts` & `server/src/controllers/documentController.ts`:
  - Dispatches `quotation` through `INR_LINE_V1` (estimated totals only) and `challan` through `CHALLAN_VAL_V1`.
  - Immutable document `type` after creation; `type` included in `createRequestFingerprint` so cross-type `Idempotency-Key` reuse returns `409 IDEMPOTENCY_CONFLICT`.
  - DB-level `type` filter on `GET /api/v2/documents` (defaults to `'invoice'`).
  - Optional `expectedType` on `getDocumentById`, `duplicateInvoiceDraft`, `renderInvoiceDraftPreviewPdf`, and `deleteDocumentDraft` (returns `404` on mismatch).
  - Sets `X-BillMitra-Document-Type` on draft PDF preview responses.
  - Preserves zero-placeholder `totals` on challans while returning authoritative valuation strictly inside `lines[].declared*` and `typeDetails`.
  - Kept `rawLinesForCalc` clean on challan partial `PATCH` updates so tax/rate fields are not injected internally.
- Lifted Phase 6 `PREVIEW_ONLY_DOCUMENT_TYPE` block in `server/src/services/templateService.ts` & `server/src/services/templateAssignmentService.ts` for validated `quotation` and `challan` template publication and assignment, retaining all required-field, duplicate-section, misleading-title, script, layout, and `realIssuanceEnabled: false` checks.
- Extended `server/src/domain/rendering/dto/renderDocumentDto.ts` and `server/src/domain/rendering/templates/declarative/declarativeRenderer.ts`:
  - Renders quotation `Validity`, `Lead Time`, `Reference`, and `ESTIMATED TOTAL`.
  - Renders challan `Purpose`, `Dispatch Date`, `Vehicle No`, `Transporter`, `Transport Ref`, hides tax/discount columns on challans, appends `Decl. Unit Val` / `Decl. Line Val` when valued, and prints `Total Declared Value` or `Valued Lines Subtotal (X/Y)` with honest disclaimer.
  - **Visual QA fix 1:** Changed quotation `showTaxBreakdown` condition from `dto.placeOfSupply !== null` to `dto.supplyKind !== null`, so non-GST quotations render `Subtotal (Non-GST)` instead of `Taxable Value: ₹0.00 / Total GST: ₹0.00`.
  - **Visual QA fix 2:** Added `columnGap: 12` between the partial-valuation note and the `Valued Lines Subtotal` box.

### Client
- Unlocked `quotation` and `challan` assignment in `client/src/features/admin/components/BusinessTemplateAssignment.tsx`, publishing in `client/src/features/templates/pages/TemplateDetailPage.tsx`, and removed `Preview Only` badge in `client/src/features/templates/pages/TemplateListPage.tsx`.
- Extended `client/src/features/invoice-drafts/types/index.ts` and `services/invoiceDraftService.ts` backward-compatibly (`type?`, `typeDetails?`, `declaredUnitValue?`, `valuationSummary?`, `defaults?`, `templateAssigned?`, `expectedType?` on `deleteDraft`).
- Added optional `submitLabel?` prop to `QuickCreateItemDialog.tsx`.
- Added lazy Quotation pages (`client/src/features/quotations/pages/{QuotationDraftListPage,QuotationEditorPage,QuotationPreviewPage}.tsx`).
- Added lazy Delivery Challan pages (`client/src/features/challans/pages/{ChallanDraftListPage,ChallanEditorPage,ChallanPreviewPage}.tsx`).
- Added `ClipboardListIcon` & `TruckIcon` to `client/src/components/ui/Icons.tsx`.
- Wired `/quotations*` and `/challans*` in `AppRouter.tsx`, `BusinessLayout.tsx` (sidebar, drawer, 4-item mobile bottom nav: `Home`, `Invoices`, `Quotes`, `Challans`), `RouteGuards.tsx` (`getSafeInternalRedirect`), and `BusinessWorkspacePage.tsx`.

### Tests
- Updated 3 superseded assertions where Phase 5/6 previously checked the old blocked behavior (`phase5.test.ts`, `phase6.test.ts`, `phase6-reliability.test.ts`).
- Added `server/src/tests/phase8.test.ts` covering `CHALLAN_VAL_V1` unit cases, quotation & challan API lifecycles, strict incompatible-field rejection, cross-type/cross-tenant isolation, `Idempotency-Key` conflict, retired template draft preview, independent `INV`/`QT`/`DC` sequences, zero sequence allocation on drafts/previews/blocked issuance, zero files written to `server/uploads/`, and `503 REAL_ISSUANCE_DISABLED` across all 3 document types and both tax modes.

## 2. Verification Results
- `npm run typecheck` (client + server strict TS): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - Main JS: `286.65 kB` (`89.04 kB` gzip) vs Phase 7 `283.42 kB` (`88.22 kB` gzip)
  - `QuotationDraftListPage`: `7.88 kB` (`2.58 kB` gz)
  - `QuotationEditorPage`: `19.86 kB` (`5.79 kB` gz)
  - `QuotationPreviewPage`: `2.98 kB` (`1.40 kB` gz)
  - `ChallanDraftListPage`: `9.14 kB` (`2.94 kB` gz)
  - `ChallanEditorPage`: `24.02 kB` (`6.45 kB` gz)
  - `ChallanPreviewPage`: `3.41 kB` (`1.58 kB` gz)
  - `PdfCanvasViewer` (shared lazy chunk): `505.88 kB` (`151.91 kB` gz)
- `npm --prefix server test`: **PASS — `59/59` tests across `16/16` suites, `0` failures** (`20.39s`).
  - Note: after the `declarativeRenderer.ts` visual QA fix and `phase8.test.ts` test-payload alignment (`itemType: 'product'`, `start - 1`, server-derived `financialYear`), the final `npm --prefix server test` passed `59/59`! Client files were not modified after the passing `npm run typecheck && npm run build`.
- **Visual PDF QA (8 synthetic renders, deleted after inspection):**
  - `01_quotation_gst.pdf` (1p), `02_quotation_nongst.pdf` (1p — verified `Subtotal (Non-GST): ₹6,576.00`), `03_quotation_multipage.pdf` (3p — `DRAFT — NOT ISSUED` & table header repeated on p.2), `04_challan_qty_only.pdf` (1p — zero prices/tax/totals), `05_challan_fully_valued.pdf` (1p — `Total Declared Value`), `06_challan_partially_valued.pdf` (1p — `— / Not declared` vs `0.00 / ₹0.00`, `Valued Lines Subtotal (2/3)` with crisp gap), `07_challan_transport_meta.pdf` (1p — custom purpose, dispatch date, vehicle, transporter, LR), `08_challan_multipage.pdf` (2p — `DRAFT — NOT ISSUED` repeated on p.2).
- **Dev DB preservation (`billmitra`, read-only):** `users: 3, businesses: 2, assets: 3, activity_logs: 23, customers: 2, items: 1, documents: 2, document_sequences: 1, templates: 6, invoices: 0` (exact match to Phase 8 baseline).
- **Git & uploads hygiene:** `git ls-files "server/.env" "server/uploads/*.pdf"` empty; `server/uploads/` contains only `.gitkeep` and the 3 original legacy trial PDFs. No commits or pushes made.

## 3. Remaining Limitations & Deferred Items
- Interactive browser QA has not been executed by the agent (owner checklist below).
- In-app sidebar/link unsaved-changes blocking remains pending the unapproved 2-file `BrowserRouter` → `createBrowserRouter` migration decision documented in `PHASE_7_FINAL_VERIFICATION.md` (`beforeunload`, `Escape`, and `Cancel` are active).
- Quotation-to-invoice conversion, commercial statuses (`sent`/`accepted`/`rejected`), e-way bills, stock ledger, statutory GST/Rule 55 legal sign-off, and official document issuance remain deferred.

## 4. Owner Manual Browser QA Checklist
1. **Super Admin:** Publish and assign one `quotation` template and one `challan` template to your test business; confirm cross-type assignment is rejected.
2. **Quotation Drafts (`/quotations`):** Create GST & non-GST quotation drafts with validity date, RFQ reference, delivery lead time, percentage discount; verify totals update cleanly and list filters out invoices/challans.
3. **Quotation Preview (`/quotations/:id/preview`):** Open preview on desktop and mobile; verify `DRAFT — NOT ISSUED` banner, `ESTIMATED TOTAL`, and `Subtotal (Non-GST)` on non-GST quotes.
4. **Delivery Challan Drafts (`/challans`):**
   - Create a quantity-only challan; verify list shows `Qty only` (not `₹0.00`) and PDF hides price/tax/total columns.
   - Create a partially valued challan (one priced line, one blank, one explicit `0`); verify list & preview distinguish `Not declared` vs `₹0.00` and label `Valued Lines Subtotal (X/Y)`.
   - Verify movement purpose, custom purpose, dispatch date, transporter, vehicle number, LR ref, and delivery address persist and render cleanly.
5. **Safety & Shortcuts:** Test `F2` save, `Escape` discard confirmation, `Alt+C` / `Alt+I` focus, duplicate, and delete on both modules. Confirm Super Admin receives no access to business drafts and `mobile` bottom nav shows `Home / Invoices / Quotes / Challans`.
