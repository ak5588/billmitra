# BillMitra V2 — Phase 6 Final Reliability Verification Report

**Date:** 29 December 2026
**Scope:** Narrow reliability verification of Phase 6 prior to owner manual acceptance. **Phase 7 has not been started.** Real GST invoicing remains blocked (`realIssuanceEnabled: false`).

---

## 1. Actual Source-Code Findings & Corrections Performed

| # | Area | Finding in Initial Phase 6 Code | Correction Made |
|---|---|---|---|
| 1 | **Platform `ActivityLog` references** | `templateService.ts` wrote `actorUserId` into required `affectedBusinessId` for platform-level template actions (`template_created`, `template_published`, `template_retired`). | Added backward-compatible `scope: 'business' \| 'platform'` (default `'business'`), index `{ scope: 1, createdAt: -1, _id: -1 }`, made `affectedBusinessId` nullable with schema validator requiring `null` for platform events and non-null `Business` ID for business events. Updated `activityService.ts` to filter by `scope` and resolve `affectedBusinessName` for business events only. Updated `ActivityLogList.tsx` to display **Platform** / **Business** badges and real target/company names. |
| 2 | **Effective required-field protection** | `templateConfigSchema.ts` checked `visible: true` only; conditional suppression (`whenHasLogo`, `whenGst`), duplicate conflicting section entries, missing invoice `taxRate`/`taxAmount` columns, and misleading titles/labels could slip through. | Added duplicate section rejection, unconditional-visibility rule for required sections (`condition` omitted or `'always'`), required `taxRate`/`taxAmount` columns on `invoice` (auto-hidden on non-GST at render time), cross-type misleading `companyHeader.title` rejection, and contradictory financial column label rejection. |
| 3 | **Quotation & Challan preview-only enforcement** | `publishTemplateVersion` and `assignTemplateToBusiness` allowed publishing and assigning `quotation`/`challan` templates despite Phase 6 deferring them to Phase 8. | Blocked publishing and new assignments for `quotation`/`challan` with `403 PREVIEW_ONLY_DOCUMENT_TYPE` (draft creation, synthetic previews, and assignment clearing remain allowed). Updated `TemplateListPage`, `TemplateDetailPage`, and `BusinessTemplateAssignment` to badge and lock preview-only types cleanly. |
| 4 | **Historical branding asset rendering bug (BSON `Binary`)** | No internal helper resolved frozen `brandingAssetIds` from MongoDB `Asset` docs; when added, `.lean()` returned MongoDB BSON `Binary` objects, causing `pdfmake` to fail with `Invalid image: Unknown image format`. | Added tenant-scoped `resolveSnapshotBrandingImages(businessId, refs)` in `documentRenderingService.ts` (including WebP→PNG via `sharp`) and safely unwrapped BSON `Binary` via `asset.data.buffer ?? asset.data` into a Node `Buffer`. |
| 5 | **Continuation-page synthetic banner** | Amber `SYNTHETIC TEMPLATE PREVIEW` banner was placed in `content[0]` (Page 1 only); pages `2..N` had no synthetic notice. | Moved the synthetic preview banner into pdfmake's native `header()` callback with safe `effectiveTop = Math.max(top, 42)` so every page (`1..N`) displays the warning cleanly. |
| 6 | **Hardcoded `539pt` canvas widths & pre-render width overflow** | `declarativeRenderer.ts` header line and `industrial-invoice@v1` top accent bar hardcoded `539pt`; 11 columns + large `72pt` margins could crush `item` column below readable width. | Created shared `layoutSafety.ts` (`A4_WIDTH_PT`, `MIN_COL_WIDTH_PT`, `computeTableColumnWidths`). Validator & renderer now share exact width math and reject impossible margin/column combinations (`400`). Replaced hardcoded `539pt` lines/rects with dynamic `printableWidthPt`. |
| 7 | **Extreme monetary value overlap under `noWrap`** | Visual QA of 11-column + `₹99,99,99,99,999.99` (`MAX_MONEY_PAISE`) caught `noWrap: true` bleeding `₹99,99,99,99,999.99` left over the `Tax` column (`405.00`). | Made cell `noWrap` width-aware inside `declarativeRenderer.ts` (`cellText.length <= floor((colW - 8) / (baseFontSize * 0.55))`). Normal amounts stay single-line; extreme 19-char amounts wrap cleanly inside their own column with zero overlap and zero lost digits. |
| 8 | **Unsupported font script handling** | Bundled Roboto fonts support Latin + `₹` only; Devanagari/Gujarati/Indic/RTL/CJK characters would silently drop glyphs. | Added `detectUnsupportedFontScripts()` in `layoutSafety.ts`; rejected explicitly in `templateConfigSchema.ts` (`400`) and `documentRenderingService.ts` (`422 UNSUPPORTED_FONT_SCRIPT`). |

---

## 2. Activity-Log & Dev DB Audit
- Read-only check on local `billmitra.activity_logs`: **`13` total events, `0` historical platform template events** — zero corrupted historical records exist locally; no migration needed.
- New platform events (`template_created`, `template_published`, `template_retired`) are verified with `scope: 'platform'`, `affectedBusinessId: null`, actual `actorUserId`, and `metadata.{templateId,templateKey,versionNumber,documentType}`.
- Business events (`template_assigned`, `template_assignment_cleared`) are verified with `scope: 'business'`, valid `affectedBusinessId`, and resolved `affectedBusinessName`.

---

## 3. Verification Matrix Summary
- **Effective required-field protection:** 11 negative validation cases verified through `POST /api/v2/admin/templates/validate` (conditional `grandTotal`/`companyHeader`/`itemTable`/`taxSummary`, duplicate conflicting section, missing `taxAmount`, misleading title `"QUOTATION"` on invoice, misleading label `"Discount"` on `taxAmount`, Devanagari footer, Gujarati column label, 11 columns + `72pt` margins). Optional sections (`whenHasBankDetails`) remain valid.
- **Quotation/Challan preview-only boundaries:** Draft (`201`) and synthetic PDF preview (`200 %PDF-`) verified; publish and assign both return `403 PREVIEW_ONLY_DOCUMENT_TYPE`.
- **End-to-end historical rendering:** Verified with real MongoDB `Asset` docs (`logoV1`, `logoV2`, cross-tenant `foreignLogo`), `Template` V1 (`declarative-layout@v1`) → publish → render → publish V2 (`industrial-invoice@v1`) → mutate company name & logo to V2 → retire V1 → re-render original snapshot. Verified identical byte length, original V1 renderer, original issuer name, original `logoV1` bytes (not `logoV2`), exact `₹1,180.00` grand total, and cross-tenant `Asset` isolation (`null`).
- **Visual PDF layout checks (inspected rendered images):**
  - `multi-page.pdf` Page 2 of 5: synthetic amber banner repeats cleanly above the repeated table header.
  - `worst-11col.pdf`: `₹99,99,99,99,999.99` wraps cleanly inside the `Total` column (`₹99,99,99,99,99` / `9.99`) with zero overlap into `Tax` (`405.00`) or `Taxable` (`2,250.00`), and `GRAND TOTAL` prints on one crisp line.
- **Resource & issuance gates:**
  - Pre-render checks enforce schema (`64 KiB`), nesting (`6`), layout fit, and script support.
  - Post-render checks enforce `MAX_PDF_BYTES` (`5 MiB`) and `MAX_PDF_PAGES` (`50`, tested `413`). Note: post-render byte checks are **not** a guaranteed pre-allocation memory cap.
  - Concurrency pool (`3` active / `10` queued) releases slots on both success and failure (`activeRenders: 0`, `queuedRenders: 0`).
  - Zero files written to `server/uploads/`.
  - `realIssuanceEnabled: false` verified even with real `resolveAssignedTemplateVersion`, published assigned invoice template, and valid GST business (`503 REAL_ISSUANCE_DISABLED`, zero sequences consumed).

---

## 4. Automated Verification Results
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - Client CSS: `65.06 kB` (`18.78 kB` gz), Main JS: `282.44 kB` (`87.98 kB` gz), lazy chunks intact
- `npm --prefix server test` (all Phase 1–6 suites against isolated `*test*` DBs, auto-dropped): **PASS (`49/49` tests across `12/12` suites)**
  - Includes new `server/src/tests/phase6-reliability.test.ts` (`5/5` tests)

---

## 5. Remaining Limitations
- **Mobile inline PDF preview:** `TemplatePreviewPanel` uses a native `<iframe src={blobUrl}>` with `AbortController` and `URL.revokeObjectURL` cleanup; some mobile browsers (notably iOS Safari / Android WebView) do not reliably render multi-page PDFs inside iframes, so the **Open Full PDF** fallback link is provided. No unapproved PDF.js viewer dependency was added.
- **Document scripts:** Bundled Roboto covers English/Latin and `₹` only; Hindi/Gujarati document label localization remains deferred.
- **Post-render PDF byte check:** Enforced after `pdfmake` builds the buffer, so it bounds HTTP response size rather than guaranteeing peak heap usage during rendering.
- **Production GST invoicing:** Still blocked (`realIssuanceEnabled: false`) pending Phase 7 invoice UI, qualified GST statutory review, and explicit activation approval.
- **Interactive browser QA:** Not run by automation; checklist below is ready for owner acceptance.
- **Git hygiene:** No commits, pushes, or deployments performed; `server/.env` and `server/uploads/*.pdf` remain untracked.

---

## 6. Owner Manual Browser QA Checklist
1. Open **Admin → Templates**; confirm `Quotation` and `Delivery Challan` entries display **Preview Only** badges and filter cleanly.
2. Create or open a `quotation` or `challan` draft; verify synthetic PDF preview renders with the amber banner on **every page** (use `multi_page` on an invoice draft to verify continuation pages `2..5`).
3. Confirm **Publish Version** is hidden on `quotation` and `challan` draft detail pages with the Phase 8 preview-only notice.
4. Open **Admin → Businesses → [Business] → Document Templates**; confirm **Quotation** and **Delivery Challan** selectors are disabled and labelled preview-only, while **Invoice** assignment works normally.
5. Assign and clear an invoice template on a business, then open **Admin → Activity**; confirm `template_created`, `template_published`, and `template_retired` show a **Platform** badge with template key/version (never a User ID labelled as Business ID), and `template_assigned` / `template_assignment_cleared` show a **Business** badge with the real company name.
6. Test `/admin/templates/import` with invalid configs (e.g., `grandTotal` conditioned on `whenHasLogo`, duplicate `grandTotal`, Hindi text in `footerText`, or `11` columns with `72pt` margins) and confirm actionable validation errors appear.
7. Verify desktop (`1280–1440px`) and mobile (`360–390px`) layouts across Light/Dark themes and confirm **Open Full PDF** opens the blob PDF cleanly on mobile.
8. Confirm `server/uploads/` gained zero new PDF files after previews.
