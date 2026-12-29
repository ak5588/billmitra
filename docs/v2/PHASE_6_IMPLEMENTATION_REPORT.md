# BillMitra V2 — Phase 6 Implementation Report

**Date:** 29 December 2026
**Phase:** Phase 6 — Template Management, Declarative JSON Import, Custom Code Renderers, Versioning, PDF Rendering Architecture & Business Assignments
**Status:** **Implemented and build/integration verified; awaiting owner manual browser acceptance.** Real GST invoicing remains blocked (`realIssuanceEnabled: false`).

---

## 1. Scope & Approved Decisions
- Recorded owner acceptance of Phase 5 technical reliability & manual browser tests in `DECISION_REGISTER.md` and `IMPLEMENTATION_STATE.md` (GST statutory review remains **pending**).
- Recorded partial Phase 6 approvals for `P05`, `P09`, and `O06`:
  - Two unified template creation paths sharing one `templates` collection, registry, DTO, security rules, and PDF engine: (1) validated declarative JSON imported/edited in Super Admin portal (no deploy required); (2) developer-created TypeScript code renderers registered statically (`industrial-invoice@v1`).
  - Selected **`pdfmake@0.3.16`** after isolated benchmark vs `PDFKit@0.21.0` ([RENDERER_BENCHMARK.md](RENDERER_BENCHMARK.md)).
  - Zero permanent PDF storage; zero drag-and-drop editor; zero arbitrary JS/TS execution; synthetic dummy-data previews only.
  - Immutable published versions; retirement blocks new assignments while keeping existing assignments and historical resolution intact.

---

## 2. Files Created / Modified

### Server (`server/`)
- **Dependencies & Assets:** Added `pdfmake` (`0.3.16`) to `server/package.json` (`+17` transitive packages, no direct `pdfkit` dependency); added `seed:templates` script; copied bundled Roboto `.ttf` files + Apache-2.0 `LICENSE.txt` into `server/src/assets/fonts/`.
- **Rendering Domain (`server/src/domain/rendering/`):**
  - `shared/currencyFormatter.ts`, `shared/amountInWords.ts`
  - `dto/renderDocumentDto.ts` (`RenderDocumentDTO`, `RENDER_VERSION = 'PDF_V1'`)
  - `schema/templateConfigSchema.ts` (strict 64 KiB validator, allowlists, XSS/URL/prototype guards, SHA-256 `configHash`)
  - `engine/pdfRendererAdapter.ts` (`pdfmake` v0.3 singleton, SSRF/LFI policy lockdown, max 3 concurrent / 10 queued, 5 MiB / 50 pages)
  - `templates/declarative/declarativeRenderer.ts` (A4 portrait layout, GST/non-GST/quotation conditional tax breakdown, `noWrap` numeric columns, `headerRows: 1`, preview banner, page numbers)
  - `templates/defaults/defaultConfigs.ts` (`invoice-standard`, `invoice-industrial-code`, `quotation-standard`, `challan-standard`)
  - `registry/rendererRegistry.ts` (`declarative-layout@v1`, `industrial-invoice@v1`)
  - `fixtures/syntheticDocumentFixtures.ts` (9 dummy fixtures using `calculateDocument()`, in-memory PNG data URLs)
- **Models / Services / Routes:**
  - `models/Template.ts`, additive `Business.assignedTemplates`, additive `ActivityLog` template actions
  - `services/documentRenderingService.ts`, `services/templateService.ts`, `services/templateAssignmentService.ts`
  - `services/businessService.ts` (admin `assignedTemplates` DTO; owner context `capabilities.realIssuanceEnabled: false`)
  - `controllers/templateController.ts`, `routes/v2/templates.ts`, `routes/v2/admin.ts` (`PUT /businesses/:id/templates/:type`)
  - `app.ts` (mounted admin template router; wired `resolveAssignedTemplateVersion` while keeping **`realIssuanceEnabled: false`** hardcoded)
  - `scripts/seedTemplates.ts` (idempotent starter draft script — never auto-assigns)
- **Tests:** `server/src/tests/phase6.test.ts` (pure formatters/schema/DTO, 9 fixtures + 200-line + `MAX_PDF_PAGES`, RBAC/CSRF, registry/schema, draft→preview→publish→immutable→concurrent duplicate→retire, assignment rules, retired resolution, historical lookup, **real-issuance gate test**).

### Client (`client/`)
- `components/ui/Icons.tsx` (`DocumentIcon`)
- `features/templates/types/index.ts`, `services/templateService.ts`
- `features/templates/components/TemplatePreviewPanel.tsx` (fixture selector, synthetic warning banner, blob `iframe` + Open Full PDF fallback, `URL.revokeObjectURL` cleanup, `AbortController`)
- `features/templates/pages/{TemplateListPage,TemplateCreatePage,TemplateImportPage,TemplateDetailPage,TemplateEditPage}.tsx` (lazy-loaded)
- `features/admin/components/BusinessTemplateAssignment.tsx`, updated `BusinessDetail.tsx`, `ActivityLogList.tsx`, `admin/types/index.ts`
- `layouts/AdminLayout.tsx` (**Templates** nav link in sidebar, drawer, bottom nav)
- `app/router/AppRouter.tsx` (lazy `/admin/templates{,/new,/import,/:id,/:id/edit}` guarded by `super_admin`)

### Documentation (`docs/v2/` & root)
- Created: `RENDERER_BENCHMARK.md`, `TEMPLATE_SYSTEM_DESIGN.md`, `TEMPLATE_JSON_SCHEMA.md`, `TEMPLATE_IMPORT_GUIDE.md`, `CUSTOM_RENDERER_DEVELOPMENT_GUIDE.md`, `PHASE_6_IMPLEMENTATION_REPORT.md`
- Updated: `DECISION_REGISTER.md`, `IMPLEMENTATION_STATE.md`, `DATABASE_DESIGN_V2.md`, `API_DESIGN_V2.md`, `SYSTEM_DESIGN.md`, `DOCUMENT_ENGINE.md`, `DEVELOPMENT_ROADMAP.md`, `TESTING_ACCEPTANCE.md`, `DESIGN_SYSTEM.md`, `README.md`

---

## 3. Issues Caught & Corrected During Verification
1. `seedTemplates.ts` called `connectDB()` without `env.mongoUri` → fixed to `connectDB(env.mongoUri)`.
2. Visual PDF QA caught **GST quotation bug:** `quotation.pdf` displayed GST-inclusive line totals (`₹4,425.00`) while hiding GST columns and printing `Subtotal (Non-GST): ₹0.00` because `declarativeRenderer.ts` checked `documentClassification === 'gst_tax_invoice'` strictly → fixed with `showTaxBreakdown = isGst || (documentClassification === 'quotation' && placeOfSupply !== null)` and added a dedicated regression test.
3. Visual PDF QA caught narrow `Item & Description` column wrapping on `long-desc.pdf` (spilled signature onto page 2) and trailing single-digit wraps on `Rate`/`Disc.` → refined proportional width multiplier (`2.75`), added `MIN_COL_WIDTH_PT` + `noWrap: c.key !== 'item'` for numeric/money cells, and adjusted `docTitleBlock` width to `142pt` so both `GSTIN` and `DELIVERY CHALLAN` fit on single lines.
4. `phase6.test.ts` asserted `err?.statusCode === 413` instead of `HttpError.status === 413` → corrected.

---

## 4. Verification Summary
- **`npm run typecheck`** (client + server, `strict: true`): **PASS**
- **`npm run build`** (Vite client + `tsc` server): **PASS**
  - CSS: `64.98 kB` (`18.77 kB` gz) vs Phase 5 `64.47 kB` (`18.67 kB` gz)
  - Main JS: `282.44 kB` (`87.97 kB` gz) vs Phase 5 `280.65 kB` (`87.59 kB` gz) — all template pages are separate lazy chunks (`2.2–9.4 kB`)
- **`npm --prefix server test`**: **PASS (`44/44` tests across `11/11` suites)** — all Phase 1–6 tests pass against isolated `*test*` DBs (auto-dropped). Final targeted re-run of `phase6.test.js` after the `noWrap` column polish: **PASS (`13/13` tests, `3/3` suites)**.
- **Zero disk persistence:** Verified `server/uploads/` contents unchanged after rendering all 9 synthetic fixtures + industrial code renderer.
- **Dev DB preservation (`billmitra`, read-only):** `users: 3, businesses: 2, assets: 3, activity_logs: 13, customers: 2, items: 1, documents: 0, document_sequences: 0, templates: 0, invoices: 0`.
- **Git hygiene:** `git ls-files "server/.env" "server/uploads/*.pdf"` returned **0** tracked files. No commits, pushes, or deployments performed.

---

## 5. Known Limitations & Remaining Gates
- **Real GST invoicing remains blocked (`realIssuanceEnabled: false`)** until Phase 7 invoice UI, qualified GST statutory review, and explicit production activation approval.
- **Quotation & Challan** designs are synthetic-preview foundations only; their full workflows belong to Phase 8.
- **Platform-level template activity logs** (`template_created`, `template_published`, `template_retired`) reuse `ActivityLog.affectedBusinessId` with `actorUserId` to keep the Phase 2 `activity_logs` schema unchanged.
- **Local Hindi/Gujarati document label localization** remains deferred (Roboto supports Latin + `₹`; Devanagari/Gujarati font subsetting can be added in a future phase if requested).
- **Phase 4→5 legacy record observation** (`users: 5, invoices: 4` → `users: 3, invoices: 0`) remains unchanged and predates Phase 6.
- **Manual browser QA** across desktop/mobile viewports and light/dark themes has **not** been executed yet.
