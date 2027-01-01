# BillMitra V2 — Phase 7 Final Reliability Verification Report

**Date:** 29 December 2026
**Scope:** Targeted reliability verification of Phase 7 prior to final owner acceptance. **Phase 8 has not been started.** Real GST/non-GST invoice issuance remains blocked (`realIssuanceEnabled: false`).

---

## 1. Confirmed Defects Found & Fixed

| # | Area | Root Cause / Confirmed Defect | Fix Implemented |
|---|---|---|---|
| 1 | **Concurrent draft create idempotency** | `validateLines` in `server/src/validators/documentValidator.ts` generated `crypto.randomUUID()` when clients omitted `lineId`. Two identical concurrent `POST /api/v2/documents` requests with the same `Idempotency-Key` produced different fingerprints and returned `[201, 409]` instead of `[200, 201]`. | Replaced random fallback with deterministic `line-${idx + 1}` when `lineId` is omitted (clients supplying UUIDs keep them). |
| 2 | **Duplicate recovery after source deletion** | `duplicateInvoiceDraft` checked source draft existence before checking `createIdempotencyKey`. If a duplicate succeeded and the source draft was later deleted, retrying with the same key returned `404` instead of recovering the created duplicate. | On `!source && idempotencyKey`, checks `DocumentModel` scoped by `{ businessId, createIdempotencyKey, type: 'invoice' }` and replays `200 { document, replayed: true }`. |
| 3 | **Draft preview `expectedRevision` & lifecycle guard** | `GET /api/v2/documents/:id/preview` allowed omitting `expectedRevision`, and `renderInvoiceDraftPreviewPdf` did not explicitly reject `issuance_pending`. | Changed to `parseRequiredExpectedRevisionQuery` (`400` when missing/invalid) and added explicit `409 DOCUMENT_ISSUANCE_PENDING` block in `documentService.ts`; updated `invoiceDraftService.ts` and `InvoicePreviewPage.tsx`. |
| 4 | **Post-login redirect missing `/invoices`** | `getSafeInternalRedirect` in `RouteGuards.tsx` omitted `/invoices`, `/invoices/*`, and `/invoices?*`, sending owners back to `/dashboard` after re-auth. | Added `/invoices` path rules for `business_owner` role. |
| 5 | **Save-while-editing race** | `InvoiceEditorPage.tsx` called `hydrateFromDocument(saved)` unconditionally when `handleSave` resolved, silently overwriting edits made while the request was in flight and clearing `isDirty`. | Captured `snapshotAtSaveStart` vs `latestSnapshotRef.current`. If edited while saving, updates `persistedDoc` & `savedSnapshot` baseline only and preserves all newer unsaved edits (`isDirty` remains `true`). |
| 6 | **Ambiguous create-key reuse after edit** | After a network/5xx failure on initial `createDraft`, editing fields and retrying reused the same `Idempotency-Key` with a mutated payload. | Tracked `ambiguousCreateFingerprintRef`; blocks silently reusing an uncertain key with changed contents and offers an explicit **Start New Draft Save** button. |
| 7 | **Immediate calculation abort** | `calcAbortRef.current?.abort()` ran only after the `320ms` debounce fired, leaving superseded request A active longer than needed. | Aborts any in-flight calculation immediately at the start of the `calcSignature` effect and marks totals stale right away. |
| 8 | **Keyboard row navigation & deletion focus** | Desktop table lacked `ArrowUp`/`ArrowDown` cross-row navigation, and removing a line left focus on `document.body`. | Added context-aware `ArrowUp`/`ArrowDown` on desktop `qty`/`rate`/`discount` inputs (preserves IME, selects, textareas, autocomplete, horizontal text cursor) and restores focus to the adjacent line or item search on removal. |
| 9 | **PDF.js Strict Mode / rapid-resize race** | Overlapping async `pdfDoc.getPage()` calls in `PdfPageCanvas` lacked a sequence guard. | Added monotonic `renderSeqRef` checked after `getPage()` and before/after `page.render()`. |

---

## 2. Unsaved-Changes Navigation Blocking — Migration Impact Assessment

Per Section 2 of the verification request, **we did not perform a broad router rewrite or attach fragile per-link handlers**.

- **Current architecture:** `client/src/App.tsx` (17 lines) wraps `<AppRouter />` in `<BrowserRouter>` (`react-router-dom@7.18.8`).
- **Limitation:** React Router's `useBlocker` API **requires a data router** (`createBrowserRouter` + `<RouterProvider />`). Under `<BrowserRouter>`, `beforeunload`, Cancel button, and `Escape` are protected, **but desktop sidebar, mobile drawer, mobile bottom nav, internal `<Link>`s, and browser Back/Forward bypass confirmation**.
- **Proposed minimal migration (awaiting owner approval — ONLY 2 files touched + 1 tiny context):**
  1. `client/src/app/router/AppRouter.tsx` — convert `<Routes>` JSX tree to `createBrowserRouter(createRoutesFromElements(...))` (exact same paths, guards, and lazy imports; zero URL or backend changes).
  2. `client/src/App.tsx` — replace `<BrowserRouter><AppRouter /></BrowserRouter>` with `<RouterProvider router={router} />`.
  3. Add tiny `UnsavedGuardProvider` (or `useBlocker` directly in `InvoiceEditorPage`) + explicit `bypassGuardRef` for security redirects (`clearSession` on revocation/suspension) and user-initiated logout check inside `BusinessLayout`.
- **Risk:** Low. Zero backend/DB changes; preserves `ThemeProvider`, `AuthProvider`, `RequireAuth`, `RequireRole`, `PublicOnly`, and all lazy chunks. **Paused pending explicit owner approval.**

---

## 3. Automated Regression Results
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - Main startup JS: `283.42 kB` (`88.22 kB` gz), lazy `PdfCanvasViewer` + local `pdf.worker.min.mjs` intact
- `npm --prefix server test` (all Phase 1–7 suites against isolated `*test*` DBs, auto-dropped): **PASS (`55/55` tests across `14/14` suites)**
  - Includes new `server/src/tests/phase7-reliability.test.ts` (`3/3` tests covering concurrent create, mutated create key conflict, competing two-tab updates, concurrent duplicate, post-edit duplicate conflict, post-delete duplicate recovery, foreign customer/item ref rejection, mandatory preview `expectedRevision`, retired-but-assigned template draft preview, `issuance_pending` lock, suspended business denial, and both GST & non-GST `503 REAL_ISSUANCE_DISABLED` checks).
- Note: `server/dist/` build and `phase7`/`phase7-reliability` fixes were verified against the exact final source. No automated browser/Playwright E2E suite is installed in this repository.

---

## 4. Data Preservation, Security & Real-Issuance Lock
- Read-only check on local `billmitra`: `users: 3, businesses: 2, assets: 3, activity_logs: 23, customers: 2, items: 1, documents: 1, document_sequences: 1, templates: 6, invoices: 0` (owner's saved draft untouched; zero test pollution).
- Zero tracked secrets/PDFs (`git ls-files "server/.env" "server/uploads/*.pdf"` empty); zero commits or pushes.
- **`realIssuanceEnabled: false`** remains hardcoded server-side for both GST and non-GST invoices. Qualified GST statutory review remains **pending**.

---

## 5. Remaining Limitations & Owner Action Needed
1. **Approve or defer the 2-file `BrowserRouter` → `createBrowserRouter` migration** to enable single, route-level `useBlocker` unsaved-changes protection across sidebar/drawer/bottom-nav/back/forward/logout.
2. **Execute manual mobile/desktop browser QA** (checklist in [PHASE_7_IMPLEMENTATION_REPORT.md](PHASE_7_IMPLEMENTATION_REPORT.md)), especially verifying:
   - `360px` / `390px` / `768px` / `1024px` / `1440px` layouts, light & dark modes.
   - Previously reported mobile PDF preview clipping fixed in **both** Admin Template Preview and Invoice Draft Preview using `PdfCanvasViewer`.
   - `ArrowUp`/`ArrowDown`, `Enter`, `F2`, `Esc`, `Alt+C`, `Alt+I` keyboard creation of a 10+ line invoice.
   - Save-while-editing preserves newer unsaved text.
   - `ConfirmDialog` covers Cancel/Escape; `beforeunload` warns on tab close/reload.
   - Real issuance stays disabled (`Issuance Disabled` badge, zero sequences incremented).
