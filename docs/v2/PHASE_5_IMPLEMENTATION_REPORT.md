# BillMitra V2 — Phase 5 Implementation Report

**Phase:** 5 — Unified Document Engine, GST Calculation, Financial-Year Numbering, Historical Snapshots & Recoverable Document Issuance  
**Date:** 28 December 2026  
**Status:** **Implemented and build/integration verified; awaiting owner manual acceptance and required review of supported tax scenarios.**  
**Phase 6 Status:** Not started / not authorized.

## 1. Approved Decisions & Phase 4 Acceptance
- Recorded owner confirmation: *"All Phase 4 final reliability verification and manual browser tests passed successfully."*
- Recorded approved Phase 5 decisions in [DECISION_REGISTER.md](DECISION_REGISTER.md) (unified engine, ordinary domestic GST & non-GST only, excl/incl modes, optional item tax defaults, item-level %/fixed discounts, `decimal.js` + integer paise, two-decimal totals with no automatic round-off, FY numbering w/ admin starting config, current India date at acceptance, saved/one-time customers & items, draft/immutable issued lifecycle, draft deletion only pre-intent, standalone-safe recoverable issuance).

## 2. Dependencies Added
- **`server/package.json`:** `decimal.js` (1 package; explicitly approved for exact server-side arithmetic; **not** added to `client/`).

## 3. Files Created & Modified
- **Server domain:** `domain/documents/calculation/{decimal,rounding,discounts,taxes,calculateDocument,index}.ts`, `domain/documents/numbering/financialYear.ts`, `domain/documents/validation/{indiaStates,canonicalFingerprint}.ts`.
- **Server models/types:** `models/{Document,DocumentSequence}.ts`, `types/document.ts`; additive extensions to `models/{Business,Item}.ts` and `types/{business,master}.ts`.
- **Server services/validators/controllers/routes:** `validators/documentValidator.ts`, `services/{documentService,documentSequenceService,documentIssuanceService}.ts`, `controllers/documentController.ts`, `routes/v2/documents.ts`; additive updates to `validators/{businessValidator,masterValidator}.ts`, `services/{businessService,itemService}.ts`, `routes/v2/admin.ts`, `app.ts`.
- **Server tests:** `tests/{documentCalculation,documentNumbering,phase5,phase5-recovery}.test.ts`.
- **Client (minimal config only):** `constants/master.ts`, `features/items/{types/index.ts,components/ItemForm.tsx,pages/ItemDetailPage.tsx}`, `features/admin/{types/index.ts,services/adminService.ts,components/DocumentSequenceConfig.tsx,components/ActivityLogList.tsx,components/BusinessDetail.tsx}`.
- **Docs:** Created `GST_CALCULATION_SPEC.md`, `DOCUMENT_NUMBERING_AND_RECOVERY.md`, `PHASE_5_IMPLEMENTATION_REPORT.md`; updated `DOCUMENT_ENGINE.md`, `DECISION_REGISTER.md`, `IMPLEMENTATION_STATE.md`, `DATABASE_DESIGN_V2.md`, `API_DESIGN_V2.md`, `SYSTEM_DESIGN.md`, `PRODUCT_REQUIREMENTS.md`, `MASTER_DATA_DESIGN.md`, `TESTING_ACCEPTANCE.md`, `README.md`.

## 4. Database Models, API Contracts & Feature Gate
- Added `documents` and `document_sequences` collections with unique partial indexes (`unique_business_type_doc_number`, `unique_business_create_idempotency`, `unique_business_issue_idempotency`, `doc_tenant_pending_recovery`, `unique_business_type_fy_series`, `unique_business_fy_prefix`).
- Additive optional fields on `Item` (`taxClassification`, `defaultGstRate`, `priceIncludesGst`) and `Business.company.tax` (`registrationCategory`, `registrationStateCode`, `permittedTaxModes`, `permittedGstRates`). Existing businesses are **never** auto-inferred as `regular_gst`.
- Added `/api/v2/documents` (`POST /calculate`, `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/issue`) and Super Admin `/api/v2/admin/businesses/:id/sequences` (`GET`, `PUT /:type`).
- **Real-issuance feature gate:** Default `createApp()` has `realIssuanceEnabled: false` and no `templateResolver`; `POST /api/v2/documents/:id/issue` fails closed (`503 REAL_ISSUANCE_DISABLED`) even if a `templateResolver` is supplied without explicit authorization. See [PHASE_5_FINAL_VERIFICATION.md](PHASE_5_FINAL_VERIFICATION.md).

## 5. Verification Results
- `npm run typecheck`: **PASS**
- `npm run build`: **PASS** (`index.css` `64.47 kB` / `18.67 kB` gz; main JS `280.65 kB` / `87.59 kB` gz; `ItemForm` `11.83 kB`, `BusinessDetail` `25.56 kB`)
- `npm --prefix server test` (all 8 suites — Phase 1: `8/8`, Calc: `3/3`, Numbering: `3/3`, Phase 2 Reliability: `5/5`, Phase 2: `2/2`, Phase 4: `5/5`, Phase 5 Recovery: `2/2`, Phase 5 API: `2/2`): **PASS (`30/30` tests, `8/8` suites, `11.43s`)**
- **Data preservation check (`billmitra`, read-only):** `customers: 2`, `items: 1`, `documents: 0`, `document_sequences: 0`, `users: 3` (`1` active `super_admin`, `1` active `business_owner`, `1` suspended `business_owner`), `businesses: 2`, `assets: 3`, `activity_logs: 13`, `invoices: 0`. Zero test documents or sequences written to `billmitra`.
- **Issues caught & fixed during verification:**
  1. Added missing `document_sequence_configured` label in `ActivityLogList.tsx`.
  2. Added `document_sequence_configured` to `ActivityLog.ts` Mongoose `enum` and returned `auditResult.recorded` boolean from `documentSequenceService.ts` (instead of `{ recorded: true }`).
  3. Updated `phase5.test.ts` snapshot assertion from `'1000'` to preserved exact `'1000.00'`.
  4. Updated `phase5-recovery.test.ts` `before_intent` branch (retry after midnight before intent is persisted legitimately uses the new India FY `27-28`).
- **Calculation performance check:** 200-line mixed inclusive/exclusive GST document calculates in `< 500ms` (verified in `documentCalculation.test.ts`).

## 6. Known Limitations & Rollback
- Real issuance requires Phase 6 template assignment & qualified GST review.
- Quotation and challan workflows remain disabled (`403 DOCUMENT_TYPE_NOT_ENABLED`).
- Standalone MongoDB rare stale-worker ABA race can leave a safe non-reused gap (never a duplicate number or duplicate issuance).
- Pre-existing Phase 2 `auditRecorded: false` limitation on non-provisioning admin mutations and legacy `jsPDF` CDN tag remain unchanged.
- Rollback: revert Phase 5 code; new `documents`/`document_sequences` collections and additive nullable fields leave Phase 1–4 data completely intact.

## 7. Phase 6 Prerequisites
- Owner manual checklist verification for Phase 5.
- Qualified GST professional review of `GST_CALCULATION_SPEC.md`.
- Explicit owner approval for Phase 6 template designs (`O06`), renderer benchmark (`P09`), and immutable template versioning (`P05`).
