# BillMitra V2 — Financial-Year Numbering & Recoverable Issuance (Phase 5 As-Built)

**MongoDB Topology:** Standalone-safe (no multi-document transactions required).  
**Timezone:** `Asia/Kolkata` (`Intl.DateTimeFormat`, independent of host OS timezone).  
**Financial Year:** April 1 through March 31 (`YYYY-04-01` → `(YYYY+1)-03-31`, code `YY-YY`, e.g. `26-27`).

## 1. Number Format & CGST Rule 46(b) Bounds
- Canonical format: `<PREFIX>/<YY-YY>/<NNNNN>`
  - Default prefixes: `INV` (invoice), `QT` (quotation), `DC` (delivery challan).
  - Admin-configurable prefix: `1..4` uppercase alphanumeric characters (`^[A-Z0-9]{1,4}$`).
  - Fixed 5-digit sequence (`00001`..`99999`).
  - Total length: `13..16` characters (**strictly ≤ 16 characters** per CGST Rule 46(b)).
- **Exhaustion policy:** When `lastAllocated >= 99999`, issuance fails safely with `409 SEQUENCE_EXHAUSTED`. Never silently widens digits or resets counters.

## 2. Uniqueness & Indexes (`document_sequences`, `documents`)
- `document_sequences`:
  - `unique_business_type_fy_series`: `{ businessId: 1, documentType: 1, financialYear: 1, series: 1 }` (unique)
  - `unique_business_fy_prefix`: `{ businessId: 1, financialYear: 1, prefix: 1 }` (unique — prevents prefix collisions across document types in the same FY)
- `documents`:
  - `unique_business_type_doc_number`: `{ businessId: 1, type: 1, documentNumber: 1 }` (partial unique excluding drafts)
  - `unique_business_create_idempotency`: `{ businessId: 1, createIdempotencyKey: 1 }` (partial unique)
  - `unique_business_issue_idempotency`: `{ businessId: 1, issueIdempotencyKey: 1 }` (partial unique)
  - `doc_tenant_pending_recovery`: `{ businessId: 1, status: 1, 'issuanceState.acceptedAt': 1 }` (partial for `issuance_pending`)

## 3. Administrative Sequence Configuration & Locking
- Endpoint: `PUT /api/v2/admin/businesses/:id/sequences/:type` (`super_admin` only; owners receive `403`).
- Allows setting `prefix`, `startingNumber` (`1..99999`), and optional `financialYear` (`YY-YY`) **before** the first reservation.
- `configLocked` transitions to `true` atomically on the first number reservation; any later edit returns `409 SEQUENCE_CONFIG_LOCKED`.
- Changes record `document_sequence_configured` in `activity_logs` (no financial contents or document records exposed).

## 4. Standalone-Safe 5-Stage Issuance State Machine
```mermaid
stateDiagram-v2
    [*] --> draft: POST /api/v2/documents
    draft --> draft: PATCH (expectedRevision CAS)
    draft --> [*]: DELETE (atomic, no intent)
    draft --> issuance_pending: Stage B (freeze snapshots + intent)
    issuance_pending --> issuance_pending: Stage C (reserve seq w/ sequenceVersion CAS)
    issuance_pending --> issued: Stage D (assign reserved number)
    issued --> issued: Stage E (clear pendingReservation)
```

| Stage | Durable Operation | Safety Guarantee |
| --- | --- | --- |
| **A. Validate & Prepare** | Auth, tenant, template feature gate, tax config, strict calculation (`allowZeroQuantity: false`), India date & FY, sequence existence & capacity. | Zero mutation and zero number consumed if prerequisites fail. |
| **B. Persist Intent** | Atomic `findOneAndUpdate({ _id, businessId, status: 'draft', revision: expectedRevision })` → `issuance_pending` with frozen snapshots, `intentId`, `acceptedDate`, `financialYear`, `issueIdempotencyKey`. | Blocks concurrent edits, deletes, and competing issuance keys immediately. |
| **C. Reserve Number** | **Strict fencing order:** (1) Read current `DocumentSequence` & `observedSeqVersion`; (2) Read **fresh** `Document` **after** obtaining `observedSeqVersion`; (3) Confirm `freshDoc.status === 'issuance_pending'` for exact `intentId`; (4) Atomically reserve against `{ _id, sequenceVersion: observedSeqVersion, pendingReservation: null, lastAllocated }`, setting `configLocked: true`, `lastAllocated += 1`, `sequenceVersion += 1`; (5) On CAS failure, reload **both** durable `Document` & `DocumentSequence` (never pair an older doc read with a refreshed `sequenceVersion`). | Deterministically prevents stale workers from allocating a second number across all tested pause barriers (`before_reserve`, `after_seq_read`, `after_fresh_doc_read`, `before_reserve_cas`, `before_finalize`, `before_cleanup`). |
| **D. Finalize Document** | Atomic `findOneAndUpdate({ _id, businessId, status: 'issuance_pending', 'issuanceState.intentId': intentId })` → `issued`, setting `documentNumber`, `issuedAt`, `stage: 'finalized'`. | Never recalculates or replaces frozen snapshots during recovery. |
| **E. Clear Reservation** | Re-verify positive durable proof that `Document` is `issued` with matching `(documentId, intentId, documentNumber)`, then conditionally clear `pendingReservation: null` matching exact `sequenceVersion` and increment `sequenceVersion`. | Never decrements `lastAllocated`, never clears on timeout, never clears solely on absence of an issued doc. |

## 5. Cross-Midnight & Cross-FY Recovery
- Once Stage B persists `acceptedDate` and `financialYear` (e.g. `2027-03-31` / `26-27`), any retry after midnight (`2027-04-01 00:30 IST` / FY `27-28`) **always** recovers using the frozen `26-27` sequence and `2027-03-31` date. `issuedAt` records the actual finalization timestamp separately.
- Verified in `phase5-recovery.test.ts` across all 8 failure-injection points (`before_intent`, `after_intent`, `before_reserve`, `after_reserve`, `before_finalize`, `after_finalize`, `after_cleanup`, `before_response`).

## 6. Stale-Worker Fencing & Remaining Limitations
- Every reservation, cleanup, and config update increments `sequenceVersion`.
- Strict ordering (**read sequence version → read fresh document → CAS against exact observed sequence version**) guarantees that if Worker B completes reservation + finalization + cleanup (`sequenceVersion` advances by at least `+2`), Worker A's stale CAS fails deterministically and Worker A reloads and returns the existing issued document with **zero extra reservation**.
- Verified deterministically using Promise barriers in `phase5-recovery.test.ts` across `before_reserve`, `after_seq_read`, `after_fresh_doc_read`, `before_reserve_cas`, `before_finalize`, and `before_cleanup`.
- **Cleanup safety:** `clearSequenceReservationIfSuperseded()` clears a mismatched reservation **only** when positive durable evidence proves the exact `(documentId, intentId)` is already `issued` under a *different* `documentNumber`, matching exact `sequenceVersion` — never solely because no issued document holds `unusedNumber`, and never on a timeout.
- **Remaining limitation:** Without multi-document transactions, an unexpected infrastructure failure between Stage C reservation and Stage D finalization leaves the sequence paused in `pendingReservation` until the pending intent is recovered (fail-closed; no silent skipping or reuse). Absolute gap-free numbering under every conceivable infrastructure failure is **not** claimed.
