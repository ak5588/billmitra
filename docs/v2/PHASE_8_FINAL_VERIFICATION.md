# BillMitra V2 — Phase 8 Final Reliability Verification Report

**Date:** 29 December 2026
**Status:** Final reliability verification complete (`63/63` automated tests passing across `18/18` suites, `typecheck` PASS, `build` PASS). **Awaiting owner manual browser QA acceptance. Do not start Phase 9 until explicitly authorized.**
**Real Issuance Status:** Strictly **disabled (`realIssuanceEnabled: false`, HTTP `503 REAL_ISSUANCE_DISABLED`)** for GST invoices, non-GST invoices, quotations, and delivery challans. Qualified GST/Rule 55 statutory review remains **pending**.

---

## 1. Confirmed Issues Found & Fixed

| # | Area | Root Cause / Confirmed Defect | Fix Implemented |
|---|---|---|---|
| 1 | **Backward-incompatible invoice create fingerprint** | Phase 8 `validateCreateDraftInput` always attaches `typeDetails: {}` even for `invoice`. `computeCanonicalFingerprint(input)` therefore hashed a different shape than pre-Phase-8 invoices (`typeDetails` absent), breaking replay of older invoice idempotency keys (`409` instead of `200`). | Built `fingerprintPayload` in `documentService.ts` omitting `typeDetails` only when `type === 'invoice'` and `typeDetails` is empty. Preserves exact pre-Phase-8 replay while keeping `type` in every digest so cross-type and mutated-payload replays remain strictly blocked (`409 IDEMPOTENCY_CONFLICT`). |
| 2 | **`PATCH /api/v2/documents/:id` missing `?type=` guard** | `get`, `duplicate`, `preview`, and `delete` enforced optional `?type=`, but `PATCH` did not accept `?type=` or pass `expectedType` into `updateDocumentDraft`. | Added optional `parseOptionalTypeQuery(req.query.type)` in `documentController.ts` and scoped lookup, atomic `findOneAndUpdate`, and conflict reload by `type: expectedType` (`404` on mismatch). Updated client `updateDraft(..., expectedType?)` and all 3 editors/lists/previews. |
| 3 | **Non-partial `typeDetails` overwrite on `PATCH`** | `validateTypeDetails` defaulted omitted keys to `''`, so a partial `PATCH` sending `{ typeDetails: { referenceNumber: 'NEW' } }` silently wiped `validityDate` / `dispatchDate` / `vehicleNumber`. | Merged existing editable `typeDetails` keys with explicitly supplied `patch.typeDetails` keys before calling `validateTypeDetails` (`{ validityDate: '' }` clears explicitly; omitted keys are preserved). |
| 4 | **In-app unsaved-changes bypass** | Under `<BrowserRouter>`, sidebar, mobile drawer, mobile bottom nav, internal links, browser Back/Forward, and Logout bypassed unsaved-changes warnings. | Executed the owner-approved minimal migration to `createBrowserRouter(createRoutesFromElements(...))` + `<RouterProvider />` (`App.tsx`, `AppRouter.tsx`), plus one shared `UnsavedChangesProvider`, `UnsavedChangesDialog`, and `useUnsavedNavigationGuard` hook (`useBlocker`). |
| 5 | **`skipRouteReplace` conflict during blocked save** | On a new draft (`isNewRoute`), calling `navigate('/.../:id/edit', { replace: true })` inside `handleSave()` while `blocker.state === 'blocked'` would race against `blocker.proceed()`. | Added `skipRouteReplace?: boolean` to `handleSave` in all 3 editors and passed `{ skipRouteReplace: true }` from `useUnsavedNavigationGuard`. |
| 6 | **Quotation & Challan editor parity gaps** | Missing `ambiguousCreateFingerprintRef` guard, missing `savedSnapshot` baseline advance on `editedDuringSave`, missing `ArrowUp`/`ArrowDown` cross-row nav & delete focus restore, missing `calcAbortRef` unmount cleanup & `setIsCalcStale(true)` on calc error, and missing mobile Discount/GST% inputs on quotations. | Brought both `QuotationEditorPage.tsx` and `ChallanEditorPage.tsx` to full Phase 7 reliability parity. Challan arrow/Enter nav strictly traverses visible `qty` & `decl` fields (never hidden GST/discount controls). |

---

## 2. Router Migration & Shared Navigation Protection

- **Files touched for migration:** [App.tsx](../../client/src/App.tsx) and [AppRouter.tsx](../../client/src/app/router/AppRouter.tsx) (exact same route URLs, `RequireAuth`, `RequireRole`, `PublicOnly`, `AdminLayout`, `BusinessLayout`, `NotFoundPage`, lazy `Suspense` chunks, `ThemeProvider`, and `AuthProvider`).
- **New shared primitives (zero new dependencies; `react-router-dom@7.18.8`):**
  - [UnsavedChangesProvider.tsx](../../client/src/app/providers/UnsavedChangesProvider.tsx) — tracks active editor guard, intercepts header **Logout**, and exposes `markSecurityBypass()` / `consumeSecurityBypass()`.
  - [UnsavedChangesDialog.tsx](../../client/src/components/ui/UnsavedChangesDialog.tsx) — single accessible modal (`Continue Editing`, `Discard Changes`, `Save & Continue`; logout variant `Discard & Logout` / `Save & Logout`).
  - [useUnsavedNavigationGuard.ts](../../client/src/hooks/useUnsavedNavigationGuard.ts) — single route-level `useBlocker` + `beforeunload` used identically by `InvoiceEditorPage`, `QuotationEditorPage`, and `ChallanEditorPage`.
- **Bypass safety:** `Save & Preview` and initial `replace` URL updates use `navigateBypassingGuard`; `BusinessLayout` calls `markSecurityBypass()` before `clearSession()` on `401` / `ACCOUNT_SUSPENDED` / `BUSINESS_SUSPENDED` so security redirects are never blocked.

---

## 3. Shared Document Type Integrity & Challan Compatibility

- **Document type enforcement across all 10 operations:**
  - `config` (`?type=` defaults `'invoice'`), `list` (DB filter by `type`, defaults `'invoice'`), `create` (immutable `type`, included in fingerprint), `calculate` (dispatches `INR_LINE_V1` vs `CHALLAN_VAL_V1`), `get` (`?type=` → `404` on mismatch), `update` (`PATCH ?type=` → `404` on mismatch; omitting `?type=` still enforces stored immutable `existing.type`!), `duplicate` (`?type=` → `404` on mismatch), `delete` (`?type=` → `404` on mismatch), `preview` (`?type=` → `404` on mismatch; `X-BillMitra-Document-Type` header), and `issue` (`503 REAL_ISSUANCE_DISABLED`).
- **Challan `taxContext.taxMode: 'non_gst'` compatibility audit:**
  - Internal compatibility discriminator only on the shared Mongoose schema (`documents.taxContext.taxMode`). Authoritative classification is always `document.type === 'challan'` and `calculationVersion === 'CHALLAN_VAL_V1'`.
  - Challans keep zeroed `totals` strictly for schema compatibility while storing valuation in `lines[].{declaredUnitValue, declaredLineValuePaise}` and `typeDetails.{valuationStatus, valuedLineCount, unvaluedLineCount, totalDeclaredValuePaise}`.
  - Future Phase 9 (History) and Phase 11 (Dashboards) **must** filter/aggregate by `document.type` and never include `challan` or `quotation` inside invoice revenue/tax totals.
- **`CHALLAN_VAL_V1` matrix (A–J):** Verified absent (`none`/`null`), explicit zero (`complete`/`0`), positive, mixed (`partial`), decimal `ROUND_HALF_UP` (`3.125 × 123.4567 = 38580` paise), large bounds + overflow rejection, invalid precision/negative/scientific rejection, clearing (`complete → none`), adding (`none → partial`), and duplication + post-delete recovery.

---

## 4. Template Renderer Coverage (Honest Audit)

- **`declarative-layout@v1` (`sourceKind: 'declarative'`):** Registered and verified for **`['invoice', 'quotation', 'challan']`** (publish, assign, preview, historical rendering, retired-version draft preview).
- **`industrial-invoice@v1` (`sourceKind: 'code_renderer'`):** Strictly **`['invoice']` only**. Creating a `quotation` or `challan` template referencing `industrial-invoice` is server-rejected (`400 UNSUPPORTED_DOCUMENT_TYPE`).
- **No dedicated TypeScript `code_renderer` currently exists for `quotation` or `challan`.** Developer registration capability is shared across all 3 types via `rendererRegistry.ts`, but only `declarative-layout@v1` is currently registered for quotations and challans.

---

## 5. Verification Results (Exact Final Source State)

- **`npm run typecheck`** (client + server, `strict: true`): **PASS**
- **`npm run build`** (client Vite + server `tsc`): **PASS**
  - Main JS: `346.57 kB` (`108.07 kB` gz) vs Phase 8 initial `286.65 kB` (`89.04 kB` gz) — `+19.03 kB` gz due to React Router `createBrowserRouter` data-router runtime.
  - Shared lazy `useUnsavedNavigationGuard` chunk: `21.23 kB` (`5.40 kB` gz).
  - Lazy editors: `InvoiceEditorPage` `29.51 kB`, `QuotationEditorPage` `23.65 kB`, `ChallanEditorPage` `26.43 kB`.
  - Shared lazy `PdfCanvasViewer`: `505.88 kB` (`151.91 kB` gz).
- **`npm --prefix server test`:** **PASS — `63/63` tests across `18/18` suites, `0` failures** (`41.08s`).
  - Added [phase8-reliability.test.ts](../../server/src/tests/phase8-reliability.test.ts) (`4` tests across `2` suites covering `CHALLAN_VAL_V1` A–I, pre-Phase-8 legacy invoice fingerprint replay, cross-type/mutated key `409`, concurrent quotation create `[200, 201]`, `PATCH ?type=` mismatch `404`, partial `typeDetails` merge & explicit clear, challan valuation clear/add/duplicate/post-delete recovery, `industrial-invoice` non-invoice rejection, `no-store` invoice/quotation/challan draft previews, hidden company profile non-blocking, suspended business `403`, zero sequence records, and zero files written to `server/uploads/`).
  - Reviewed `git diff` on `phase5.test.ts`, `phase6.test.ts`, and `phase6-reliability.test.ts`: confirmed edits changed **only** deliberately superseded `DOCUMENT_TYPE_NOT_ENABLED` / `PREVIEW_ONLY_DOCUMENT_TYPE` assertions.
- **Dev DB preservation (`billmitra`, read-only):** `users: 3, businesses: 2, assets: 3, activity_logs: 23, customers: 2, items: 1, documents: 2, document_sequences: 1, templates: 6, invoices: 0` (exact match to baseline).
- **Git & uploads hygiene:** `git ls-files "server/.env" "server/uploads/*.pdf"` empty; `server/uploads/` contains only `.gitkeep` and the 3 original legacy trial PDFs. No commits or pushes made.

---

## 6. Remaining Limitations & Honest Scope Notes

- **No automated browser/Playwright E2E suite** is installed in this repository; live browser rendering, focus traps, IME composition, and mobile viewport interactions require owner manual QA below.
- Visual PDF page-image inspection for all 8 quotation/challan variants (including the non-GST `Subtotal (Non-GST)` and `columnGap: 12` fixes) was performed immediately prior in Phase 8; server-side `invoice`, `quotation`, and `challan` preview generation was re-verified via automated tests in `phase8-reliability.test.ts`.
- Deferred items remain untouched: quotation conversion, commercial statuses (`sent`/`accepted`/`rejected`), e-way bills, stock tracking, payment tracking, Phase 9 document history/migration, Phase 10 print/download/share, Phase 11 dashboards, dedicated quotation/challan code renderers, and qualified GST/Rule 55 legal sign-off.

---

## 7. Owner Manual Browser Acceptance Checklist

1. **Router & Protected Routes:** Reload nested URLs (`/invoices`, `/quotations/new`, `/challans/new`, `/admin/templates`), test browser Back/Forward, unknown URL (404), logged-out redirect restoration to `/quotations` and `/challans`, forced password change, and suspended-business redirect (never stuck in a blocker dialog).
2. **Application-Wide Unsaved-Changes Blocker (all 3 editors):** Edit a field in Invoice, Quotation, and Challan editors and click: desktop sidebar link, mobile drawer link, mobile bottom nav item, internal link, browser Back, Cancel, Escape, and **Logout**. Verify:
   - Single modal appears with `Continue Editing`, `Discard Changes`, and `Save & Continue` (or `Discard & Logout` / `Save & Logout`).
   - Clean forms never prompt.
   - `Save & Preview` never prompts.
   - Invalid/failed save keeps you inside the editor with your text intact.
   - Refresh/tab close triggers native browser `beforeunload` warning when dirty.
3. **Keyboard & Responsive (`360px`, `390px`, `768px`, `1024px`, `1440px`, light & dark):**
   - `F2`, `Enter`, `ArrowUp`/`ArrowDown` across visible fields (challan skips hidden GST/discount fields), `Alt+C`, `Alt+I`, `Esc`, row delete focus restore, quick-create dialog focus trap.
   - Verify quotation mobile cards show Discount and (when GST mode) GST % controls.
4. **PDF Preview (desktop & mobile PDF.js viewer):**
   - GST quotation, non-GST quotation (`Subtotal (Non-GST)`), qty-only challan (no price/tax/total), zero-valued challan (`₹0.00`), partially valued challan (`Not declared` vs `₹0.00`, `Valued Lines Subtotal (X/Y)`), transport metadata challan, and multi-page continuation (`DRAFT — NOT ISSUED` on page 2).
5. **Issuance & Isolation:** Confirm Super Admin cannot view drafts, cross-type edit URLs (e.g., `/invoices/<challanId>/edit`) fail safely (`404`), and real issuance stays disabled for all document types.
