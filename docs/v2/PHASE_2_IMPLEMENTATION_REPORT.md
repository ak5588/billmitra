# BillMitra V2 — Phase 2 Implementation Report

**Date:** 28 December 2026
**Phase:** Phase 2 — Super Admin Portal, Business Provisioning, Company Configuration, and Tenant Isolation
**Status:** Implemented & verified via typecheck, production builds, and isolated `node:test` + Supertest integration suite (manual browser QA checklist provided for owner).

---

## 1. Approved Decisions Applied
- `P01`: One owner account per business via unique `businesses.ownerUserId`; no staff accounts or membership collection.
- `O04`: Page-only company profile visibility (`visibility.showCompanyProfile`), enforced on both backend (`/api/v2/business/profile` + `/api/v2/assets/:id`) and frontend UI.
- `O07`: Super Admin cannot access client invoices, quotations, challans, customers, or items.
- `P14`: Administrative `activity_logs` collection recording non-sensitive metadata only.
- `P15`: Compressed, immutable, versioned branding assets (`logo`, `signature`, `stamp`, `payment_qr`) stored in MongoDB `assets` collection via `sharp`. No generated PDFs stored.
- `P16`: Temporary password on onboarding and admin reset with `mustChangePassword: true` and `authVersion` session revocation.

## 2. Phase 1 Manual Verification Status
- Owner confirmed Phase 1 manual browser verification passed locally and successfully created the actual local `super_admin` account via `bootstrap:admin`.
- Production HTTPS deployment verification remains deferred to Phase 12.

## 3. Actual Phase 2 Implementation Scope
Implemented: `Business`, `Asset`, and `ActivityLog` models; standalone-safe recoverable provisioning; `sharp` image validation/compression pipeline; server-side business tenant resolution in `authMiddleware`; legacy `/invoice/*` safely disabled (`403 LEGACY_MODULE_DISABLED`); `/api/v2/admin/*`, `/api/v2/business/*`, `/api/v2/assets/:id`; full Super Admin UI (`AdminPortal`, `BusinessList`, `CreateBusinessForm`, `BusinessDetail`, `ActivityLogList`); read-only Business Owner UI (`OwnerPortal`); accessible `ConfirmDialog`; and automated `phase2.test.ts`.

Explicitly NOT implemented (out of scope): URL routing/shell redesign (Phase 3), customers/items (Phase 4), shared document engine/GST/numbering (Phase 5), templates/PDF refactor (Phase 6/10), dashboards (Phase 11), deployment (Phase 12).

## 4. Files Created & Modified

### Server — Created
- `server/src/types/business.ts`
- `server/src/models/Business.ts` (`businesses` collection)
- `server/src/models/Asset.ts` (`assets` collection)
- `server/src/models/ActivityLog.ts` (`activity_logs` collection)
- `server/src/utils/imageProcessor.ts`
- `server/src/validators/businessValidator.ts`
- `server/src/services/activityService.ts`
- `server/src/services/assetService.ts`
- `server/src/services/businessService.ts`
- `server/src/controllers/adminController.ts`
- `server/src/controllers/businessController.ts`
- `server/src/controllers/assetController.ts`
- `server/src/routes/v2/admin.ts`
- `server/src/routes/v2/business.ts`
- `server/src/routes/v2/assets.ts`
- `server/src/tests/phase2.test.ts`

### Server — Modified
- `server/package.json` & `server/package-lock.json` (added `sharp`)
- `server/src/types/auth.ts` (added optional `businessId` on `SafeUserResponse`)
- `server/src/services/authService.ts` (verified business status on `business_owner` login; included `businessId` when active)
- `server/src/middlewares/authMiddleware.ts` (resolved trusted `businessId` via unique `businesses.ownerUserId`; blocked `suspended`/`provisioning` businesses immediately)
- `server/src/routes/invoice.ts` (returns `403 LEGACY_MODULE_DISABLED` after full auth/role/business checks)
- `server/src/app.ts` (mounted v2 admin/business/assets routers; allowed `Idempotency-Key` in CORS; lowered global JSON limit to `1mb` with route-scoped `4mb` limit ONLY on `POST /api/v2/admin/businesses/:id/assets`)

### Client — Created
- `client/src/components/ui/ConfirmDialog.tsx`
- `client/src/features/admin/types/index.ts`
- `client/src/features/admin/services/adminService.ts`
- `client/src/features/admin/components/BusinessList.tsx`
- `client/src/features/admin/components/CreateBusinessForm.tsx`
- `client/src/features/admin/components/BusinessDetail.tsx`
- `client/src/features/admin/components/ActivityLogList.tsx`
- `client/src/features/admin/components/AdminPortal.tsx`
- `client/src/features/company/services/companyService.ts`
- `client/src/features/company/components/OwnerPortal.tsx`

### Client — Modified
- `client/src/App.tsx` (wired `AdminPortal`, `OwnerPortal`, `ForcePasswordChange`, and kept `business_owner` setup-pending fallback; newly provisioned owners never touch legacy V1 invoice editor)

### Documentation Updated
- `docs/v2/DECISION_REGISTER.md`
- `docs/v2/IMPLEMENTATION_STATE.md`
- `docs/v2/PHASE_2_IMPLEMENTATION_REPORT.md` (this file)
- `README.md`

**Files removed:** None.

## 5. New Dependencies
- **`sharp` (`^0.35.6`, `server/` runtime):** Narrowly scoped raster image decoder/re-encoder to validate magic bytes, block decompression bombs (`limitInputPixels`), strip metadata, resize, and compress PNG/JPEG/WebP branding assets in memory. Verified compatible with Node v22.20.0 on Windows. No client dependencies added.

## 6. Database Schema, Indexes & Provisioning Strategy
- **MongoDB topology verified:** Local instance is **standalone** (`setName: null`, transactions unavailable).
- **Recoverable standalone-safe provisioning (`provisionBusiness`):**
  1. Checks `Idempotency-Key` + SHA-256 hash of non-secret metadata (never password/hash). Replays completed records (`200 replayed: true`) or recovers interrupted `provisioning` records; rejects mismatched payload (`409 IDEMPOTENCY_CONFLICT`).
  2. Rejects existing/legacy owner email (`409 EMAIL_EXISTS`).
  3. Creates owner in blocked `suspended` state with `role: 'business_owner'`, `authVersion: 0`, `mustChangePassword: true`.
  4. Creates business in `provisioning` state with unique `ownerUserId`.
  5. Activates owner, then activates business (fail-closed: any partial state cannot authenticate or access resources).
  6. Records idempotent `activity_logs` entry (`idempotencyKey: 'business_created:<businessId>'`).
- **New collections & indexes:**
  - `businesses`: `unique_owner_user_id` (`ownerUserId` unique), `unique_provisioning_key` (`provisioningKey` unique sparse), `business_status_created` (`status`, `createdAt`, `_id`), `business_normalized_name`.
  - `assets`: `unique_business_asset_hash` (`businessId`, `kind`, `contentHash` unique — per-business dedup only).
  - `activity_logs`: `activity_business_created`, `activity_action_created`, `activity_actor_created`, `unique_activity_idempotency_key` (sparse unique).

## 7. Image Validation & Storage Limits (`imageProcessor.ts`)
- Accepted formats: **PNG, JPEG, WebP only** (verified from actual decoded bytes via `sharp`, NOT file extension/declared MIME). SVG, HTML, scripts, and remote URLs rejected.
- `MAX_UPLOAD_BYTES`: **2 MiB** decoded input (`4mb` route-scoped JSON parser).
- `MAX_STORED_BYTES`: **512 KiB** normalized binary in MongoDB.
- `MAX_DIMENSION`: **1600 px** longest side (`withoutEnlargement: true`).
- `MAX_INPUT_PIXELS`: **16 MP** (decompression-bomb protection).
- Automatically rotates from EXIF then strips EXIF/XMP/IPTC metadata. Preserves transparency and QR sharpness via PNG/lossless-WebP fallback.
- Replacing a branding asset creates a new immutable version; identical content within the same business reuses the existing version.

## 8. Actual Phase 2 API Contracts
All routes under `/api/v2`, protected by Phase 1 cookie JWT + CSRF/Origin guard:
- **Admin (`super_admin`):**
  - `GET /api/v2/admin/businesses` (`q`, `status`, `page`, `limit <= 50`)
  - `POST /api/v2/admin/businesses` (optional `Idempotency-Key` header)
  - `GET /api/v2/admin/businesses/:id`
  - `PATCH /api/v2/admin/businesses/:id/profile` (`expectedRevision`)
  - `PATCH /api/v2/admin/businesses/:id/owner` (`expectedRevision`; email change increments `authVersion`)
  - `PATCH /api/v2/admin/businesses/:id/status` (`active` | `suspended`; increments owner `authVersion`)
  - `PATCH /api/v2/admin/businesses/:id/visibility` (`showCompanyProfile` boolean, `expectedRevision`)
  - `POST /api/v2/admin/businesses/:id/reset-password` (15–72B temp password, `mustChangePassword: true`, increments `authVersion`)
  - `POST /api/v2/admin/businesses/:id/assets` (`kind`, `dataUrl`, route-scoped `4mb` JSON limit)
  - `GET /api/v2/admin/activity` (`businessId`, `action`, `page`, `limit <= 50`)
- **Business Owner (`business_owner` + active verified `businessId`):**
  - `GET /api/v2/business/context` (minimal safe context — never leaks hidden profile fields)
  - `GET /api/v2/business/profile` (read-only profile; `403 PROFILE_HIDDEN` when visibility is disabled)
- **Assets (authenticated):**
  - `GET /api/v2/assets/:id` (`super_admin` any; `business_owner` only current assigned asset of own business when `showCompanyProfile === true`; `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`)
- **Legacy `/invoice/*`:** Blocked with `403 LEGACY_MODULE_DISABLED` after full Phase 1 auth/role/business checks.

## 9. Existing Data Preservation Evidence (Read-Only Local DB Check)
Compared before and after Phase 2 on `mongodb://localhost:27017/billmitra`:
- `users`: **unchanged** — `2` unprovisioned legacy records + `1` active `super_admin` (`3` total).
- `invoices`: **unchanged** — `4` documents, `totalAmount: 1050`, `totalTax: 50`, identical IDs (`691f545ea8c98f9f9d4ab090`, `691f54dea8c98f9f9d4ab097`, `691f59dcca840948fd18b6fe`, `691f5a24ca840948fd18b706`).
- `server/.env`: exists locally (`True`), untracked from Git.
- `server/uploads/*.pdf`: `3` local files preserved, untracked from Git.
- New collections (`businesses`, `assets`, `activity_logs`) contain `0` documents in dev DB.

## 10. Verification & Test Results
| Check | Command | Actual Result |
| --- | --- | --- |
| Root typecheck (client + server) | `npm run typecheck` | **PASS** (0 errors, `strict: true`) |
| Root production build (client + server) | `npm run build` | **PASS** (`client/dist/assets/index-KF5GgHk3.js` 270 kB, `server/dist/server.js`) |
| Server automated tests (Phase 1 + Phase 2) | `npm --prefix server test` | **PASS** (`10/10` test cases across `2` suites, 0 failures, isolated auto-dropped test DBs) |
| Local DB & Git preservation check | `phase2-baseline.js` + `git ls-files` | **PASS** |
| **Interactive browser QA** | — | **Not run** — requires signing in with owner's private Super Admin account; no demo businesses created in dev DB. |

## 11. Security Limitations, Rollback & Phase 3 Prerequisites
- **Limitations:** No URL routing yet (Phase 3); in-memory rate limiting is single-instance only; branding assets currently stored as MongoDB `Buffer` (no external object storage yet); `auditRecorded: false` is surfaced honestly if an audit write fails on standalone MongoDB without transactions.
- **Rollback:** Non-destructive — do not drop `businesses`, `assets`, or `activity_logs` or delete local files. Revert code via Git while keeping data intact; do not re-enable public signup, `?token=`, or legacy invoice access.
- **Owner Manual-Testing Checklist:**
  1. Sign in as Super Admin at `http://localhost:3000`.
  2. Create a test business (use a generated temp password), upload logo/signature/stamp, verify Activity tab.
  3. Toggle Company Profile visibility off → sign in as owner → change temp password → re-login → verify Company Profile tab is hidden.
  4. Toggle visibility back on → refresh owner → verify read-only profile and branding images load.
  5. Test Suspend → verify owner is immediately blocked; test Reactivate → verify old session stays invalid; test Password Reset.
  6. Test desktop + mobile widths and keyboard navigation (Tab/Shift+Tab/Esc in dialogs).
## 12. Final Reliability Verification Addendum (28 December 2026)

### Issues Identified & Corrected
1. **Orphaned suspended owner bug in `provisionBusiness`:** A hard crash after `User.create` and before `Business.create` previously left a suspended owner blocking idempotent retries with `409 EMAIL_EXISTS`.
   - **Fix:** Added optional additive `provisioningKey` (sparse unique index `unique_user_provisioning_key`) on `User.ts`. During retry with the **exact matching** `Idempotency-Key`, `email`, `role: 'business_owner'`, `status: 'suspended'`, and zero linked businesses, `provisionBusiness` safely resumes creating the business and clears `owner.provisioningKey` once active. Legacy/unrelated accounts are never reused.
2. **Client `Idempotency-Key` rotation bug in `CreateBusinessForm.tsx`:** Editing identity fields after a validation/conflict error reused the old `Idempotency-Key`, causing `409 IDEMPOTENCY_CONFLICT`.
   - **Fix:** Preserves the same `Idempotency-Key` for identical retries; rotates only if `companyName`, `ownerName`, `ownerEmail`, or `showCompanyProfile` changes.
3. **Concurrent status transition race in `updateBusinessStatus`:** `business.save()` lacked atomic compare-and-set.
   - **Fix:** Updated `suspend` and `reactivate` to use atomic `Business.findOneAndUpdate({ _id, revision })` when `expectedRevision` is provided (with fail-closed rollback on reactivation CAS conflict).

### Failure Scenarios Verified (`server/src/tests/phase2-reliability.test.ts`)
- Hard crash after owner creation, before business creation → fail-closed (`403 ACCOUNT_SUSPENDED`), different key rejected, different email rejected, matching retry recovers cleanly & clears `provisioningKey`: **PASS**
- Crash after business creation (`provisioning`), before owner activation → fail-closed, retry recovers: **PASS**
- Crash after owner activation, before business activation → fail-closed (`403 BUSINESS_PROVISIONING`), retry recovers: **PASS**
- Audit write failure on `business_created` → returns `auditRecorded: false`, retry backfills missing audit row without duplicating business/owner/audit log: **PASS**
- Concurrent onboarding requests (same & different keys) → exactly 1 business and 1 owner created: **PASS**
- Partial suspension, partial reactivation, concurrent `suspend` vs `reactivate` CAS race, repeated suspend, and independently suspended owner → strictly fail-closed & old cookies rejected: **PASS**

### Remaining Architectural Limitation (Audit Recovery)
- `business_created` audit recovery is **already safe and idempotent** on retry.
- Non-provisioning mutations (`profile`, `owner`, `status`, `visibility`, `reset-password`, `assets`) currently return `auditRecorded: false` if `ActivityLog.create` fails after the primary write on standalone MongoDB. Guaranteeing zero lost audit rows for those mutations requires either MongoDB replica-set multi-document transactions (standard on Atlas) or a future owner-approved pending-audit/outbox design. No background workers or new collections were introduced.

### Post-Fix Verification Totals
- `npm run typecheck`: **PASS** (0 errors)
- `npm run build`: **PASS** (`client/dist/assets/index-Ci7myz8W.js` 270.32 kB, `server/dist/server.js`)
- `npm --prefix server test`: **PASS** (`15/15` tests across `3/3` suites)
- Local DB & Git safety check: unchanged (`2` unprovisioned users + `1` active `super_admin`; `4` invoices `totalAmount: 1050`, `totalTax: 50`; `server/.env` & `3` PDFs local and untracked).
