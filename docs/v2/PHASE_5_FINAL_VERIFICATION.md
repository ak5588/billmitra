# BillMitra V2 — Phase 5 Final Reliability Verification

**Date:** 28 December 2026  
**Scope:** Narrowly scoped reliability verification & corrections for the Phase 5 Unified Document Engine, GST Calculation, FY Numbering, and Recoverable Issuance.  
**Phase 6 Status:** **Not started / not authorized.**  
**Dependencies Added:** **None** (only `decimal.js` from Phase 5 remains).

---

## 1. Issues Identified & Changes Made

| # | Finding | Severity | Correction Made |
| --- | --- | --- | --- |
| 1 | Stage C previously read `freshDoc` and then performed the sequence CAS without guaranteeing that `sequenceVersion` was read **before** `freshDoc`, leaving a theoretical stale-worker ABA window where a second number could be reserved for an already-issued document. | High (numbering integrity) | Reordered Stage C in `documentIssuanceService.ts` to strictly: **(1)** read current `DocumentSequence` & `observedSeqVersion` → **(2)** read **fresh** `Document` **after** obtaining `observedSeqVersion` → **(3)** verify still `issuance_pending` for exact `intentId` → **(4)** atomic CAS against exact `sequenceVersion` & `pendingReservation: null` → **(5)** reload **both** `Document` and `DocumentSequence` on CAS failure. |
| 2 | `clearSequenceReservationIfUnused()` checked only absence of an issued document holding `unusedNumber`, which is insufficient proof when another operation might still be pending. | High (safety) | Replaced with `clearSequenceReservationIfSuperseded()`, requiring **positive durable evidence** that the exact `(documentId, intentId)` is already `issued` with a *different* `documentNumber`, AND matching exact `sequenceVersion` on cleanup. Both `clearSequenceReservationIfFinalized()` and `clearSequenceReservationIfSuperseded()` enforce exact `sequenceVersion` CAS. Zero timeout-based release; never decrements `lastAllocated`. |
| 3 | Real issuance gating depended solely on `templateResolver` presence — plugging a real resolver in Phase 6 would have automatically allowed real production invoice issuance. | High (release gate) | Added independent server-only `realIssuanceEnabled?: boolean` flag (defaults `false`) on `IssuanceDependencies`. Returns `503 REAL_ISSUANCE_DISABLED` even when a valid `templateResolver` is supplied. Missing resolver separately returns `503 TEMPLATE_RESOLVER_NOT_CONFIGURED`. Unreachable via HTTP headers, query params, body, env shortcuts, or tenant settings. |
| 4 | `MAX_MONEY_PAISE` (`9_999_999_999_999` paise = `₹99,999,999,999.99`) was inaccurately labeled `~₹99,999 crore` instead of `≈ ₹10,000 crore` (`9,999.999999999 crore`). | Low (doc error) | Corrected in `server/src/domain/documents/calculation/decimal.ts`, `GST_CALCULATION_SPEC.md`, and `PHASE_5_FINAL_VERIFICATION.md`. |
| 5 | Documentation drift: `IMPLEMENTATION_STATE.md` approved/unapproved summary, `DATABASE_DESIGN_V2.md` as-built `documents`/`document_sequences` fields, stale-worker recovery description, and `ISSUANCE_NOT_AVAILABLE` → `REAL_ISSUANCE_DISABLED`. | Low (doc drift) | Synchronized `IMPLEMENTATION_STATE.md`, `DATABASE_DESIGN_V2.md`, `API_DESIGN_V2.md`, `DOCUMENT_ENGINE.md`, `DOCUMENT_NUMBERING_AND_RECOVERY.md`, `GST_CALCULATION_SPEC.md`, and `PHASE_5_IMPLEMENTATION_REPORT.md`. |

---

## 2. Stale-Worker Race — Before & After
- **Before:** Worker A could read `Document` as `issuance_pending`, pause, let Worker B finish C→D→E, then read fresh `DocumentSequence` and reserve a second number before Stage D caught the status change.
- **After:** Worker A captures `observedSeqVersion` **first**, reads **fresh** `Document` **second**, and attempts CAS strictly against `observedSeqVersion`. Any completed B pass (C→D→E) advances `sequenceVersion` by at least `+2` (or leaves `pendingReservation != null`), guaranteeing Worker A's CAS fails deterministically. Worker A reloads durable state and returns the existing issued document with **zero extra reservation**.

---

## 3. Deterministic Concurrency & Failure-Injection Results (`phase5-recovery.test.ts`)
- **8 crash recovery stages (preserved):** `before_intent`, `after_intent`, `before_reserve`, `after_reserve`, `before_finalize`, `after_finalize`, `after_cleanup`, `before_response` — all pass across simulated midnight/FY boundary (`2027-03-31 23:30 IST` → `2027-04-01 00:30 IST`) with frozen accepted snapshots & FY `26-27` preserved (and `before_intent` cleanly accepting under `27-28`).
- **6 deterministic Promise-barrier stale-worker tests (NEW):**
  - Worker A paused at: `before_reserve`, `after_seq_read`, `after_fresh_doc_read`, `before_reserve_cas`, `before_finalize`, `before_cleanup`.
  - Worker B runs full C→D→E while Worker A is paused.
  - Worker A resumes → returns Worker B's exact issued document number.
  - Verified `lastAllocated` incremented **exactly once** per logical issuance, `pendingReservation === null`, and the **next independent document** receives the exact expected sequential number with **zero gaps**.
  - Verified locked sequence rejects concurrent `configureDocumentSequence()` (`SEQUENCE_CONFIG_LOCKED`).
- **Simultaneous races (preserved):** 6-way same-draft race issues exactly once; 6-way separate-draft concurrent issue assigns strictly unique sequential numbers.
- **Remaining limitation:** Without multi-document transactions, an unexpected hard crash between Stage C reservation and Stage D finalization leaves `pendingReservation` set (fail-closed) until that intent is recovered. Absolute gap-free numbering under every conceivable infrastructure failure is **not** claimed.

---

## 4. Real-Issuance Gate & Admin Privacy Verification
- Default `createApp()` returns **`503 REAL_ISSUANCE_DISABLED`**.
- `createApp({ issuanceDeps: { realIssuanceEnabled: false, templateResolver: async () => ({ templateVersionId: 'real-tpl-v1' }) } })` **still returns `503 REAL_ISSUANCE_DISABLED`** (verified in `phase5.test.ts`).
- `GET /api/v2/admin/businesses/:id/sequences` returns **only** the 14 allowlisted configuration fields (`businessId`, `configLocked`, `createdAt`, `documentType`, `financialYear`, `hasPendingReservation`, `id`, `lastAllocated`, `nextPreview`, `prefix`, `sequenceVersion`, `series`, `startingNumber`, `updatedAt`) — zero document IDs, customer/item data, totals, snapshots, or idempotency keys (asserted via `assert.deepEqual(seqKeys, ...)`).

---

## 5. GST Calculation Contract Verification
- `INR_LINE_V1` order of operations verified against `GST_CALCULATION_SPEC.md` (exact `decimal.js`, integer paise, `ROUND_HALF_UP`, safe integer bounds, inclusive/exclusive/discount/component reconciliation).
- Verified empty `permittedGstRates: []` fails closed for real GST issuance with `409 PERMITTED_RATES_REQUIRED`.
- Verified equivalent rate strings `'18'` and `'18.00'` compare equal via `normalizeRateKey()`.
- Added comparative odd-paise evidence test (`₹1.00 @ 5%` intra-state): `INR_LINE_V1` rounds `totalTax` (`5p`) then splits (`CGST 3p`, `SGST 2p`, sum `5p`), whereas independent component half-up rounding (`2.5p` each) would produce `CGST 3p + SGST 3p = 6p`.
- **Production GST review remains pending.** No statutory compliance claim is made.

---

## 6. Data Preservation Observation (Read-Only)
- Current local `billmitra` counts: `customers: 2`, `items: 1`, `documents: 0`, `document_sequences: 0`, `users: 3` (`1` active `super_admin`, `1` active `business_owner`, `1` suspended `business_owner`), `businesses: 2`, `assets: 3`, `activity_logs: 13`, `invoices: 0`.
- **Predating Phase 5:** Earlier Phase 4 reports saw `users: 5, invoices: 4`; later Phase 4 final reliability verification and Phase 5 both saw `users: 3, invoices: 0`. Code audit confirmed no Phase 4 or Phase 5 code deletes legacy users/invoices. **Owner confirmation requested:** please confirm whether those 2 legacy trial users and 4 trial invoices were intentionally removed outside the app.

---

## 7. Exact Verification Results
- `npm run typecheck`: **PASS**
- `npm run build`: **PASS** (`index.css` `64.47 kB` / `18.67 kB` gz; main JS `280.65 kB` / `87.59 kB` gz)
- `npm --prefix server test`: **PASS — `31/31` tests across `8/8` suites** (`14.68s`):
  - Phase 1 Auth, Security & Tenant Foundation: `8/8`
  - Phase 5 Pure Monetary Calculation Engine (`INR_LINE_V1`): `3/3`
  - Phase 5 Indian Financial-Year Numbering: `3/3`
  - Phase 2 Final Reliability & Failure-Recovery: `5/5`
  - Phase 2 Admin Portal, Provisioning, Assets & Tenant Isolation: `2/2`
  - Phase 4 Customer Master & Unified Item Catalog: `5/5`
  - Phase 5 Standalone-Safe Failure Recovery & Concurrency (incl. 6 deterministic barriers): `3/3`
  - Phase 5 Document APIs, Feature Gate, Snapshots, Isolation & Item Tax Regression: `2/2`

---

## 8. Owner Manual Acceptance Checklist
*(Automated tests passed; **interactive browser QA has NOT been executed by the agent**.)*
1. Confirm intentional removal (or note) of the 2 legacy trial users and 4 trial invoices observed prior to Phase 5.
2. Confirm Super Admin and Business Owner logins work and existing businesses (`2`), customers (`2`), and item (`1`) remain intact.
3. Confirm existing items work without tax defaults and optional tax defaults save/validate cleanly.
4. Inspect Super Admin **Tax Registration** & **Financial-Year Numbering Configuration** panel on Business Detail (configure only on a test business if desired).
5. Confirm Business Owner receives `403` on `/api/v2/admin/businesses/:id/sequences` and Super Admin receives `403` on `/api/v2/documents/*`.
6. Confirm no invoice editor, print, PDF download, or issuance UI is exposed yet.
7. Arrange qualified GST professional review of `GST_CALCULATION_SPEC.md` (including odd-paise split policy) before enabling live GST billing.

**Next Gate:** Confirm Phase 5 manual acceptance and explicitly authorize **Phase 6** (template registry/assignment only — Phase 7 = invoice UI, Phase 8 = quotation/challan, Phase 9 = history, Phase 10 = print/download/sharing).
