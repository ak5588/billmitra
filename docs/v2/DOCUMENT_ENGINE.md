# BillMitra V2 — Shared Document Engine (Phase 5 As-Built)

**Status:** Core backend domain engine implemented & integration-tested (real issuance gated until Phase 6 template assignment).  
**See also:** [GST_CALCULATION_SPEC.md](GST_CALCULATION_SPEC.md), [DOCUMENT_NUMBERING_AND_RECOVERY.md](DOCUMENT_NUMBERING_AND_RECOVERY.md), [PHASE_5_IMPLEMENTATION_REPORT.md](PHASE_5_IMPLEMENTATION_REPORT.md).

## 1. Architecture
One unified document engine (`documents`, `document_sequences`) supports the schema foundation for `invoice`, `quotation`, and `challan` without duplicating financial logic:
- **Enabled in Phase 5:** `invoice` calculation preview, draft create/get/partial-PATCH/delete, plus issuance engine verified behind an internal server-only feature gate.
- **Disabled until approved phases:** `quotation` and `challan` endpoints return `403 DOCUMENT_TYPE_NOT_ENABLED`. Real HTTP issuance returns `503 ISSUANCE_NOT_AVAILABLE` until Phase 6 template registry/assignment is implemented and statutory review completes.

## 2. Module Separation (`server/src/`)
- `domain/documents/calculation/` — Pure deterministic `INR_LINE_V1` calculator using cloned `decimal.js` (`precision: 40`, `ROUND_HALF_UP`). Zero Express, Mongoose, clock, or global mutable state.
- `domain/documents/numbering/financialYear.ts` — `Asia/Kolkata` date & FY (`April 1 – March 31`), Rule 46(b) 16-char formatting.
- `domain/documents/validation/{indiaStates.ts,canonicalFingerprint.ts}` — Reviewed India state/UT codes (`01`–`38`, excl. `97`), deterministic SHA-256 request fingerprinting.
- `models/{Document.ts,DocumentSequence.ts}` — Strict schemas (`strict: 'throw'`), immutable `businessId`/`createdByUserId`, **zero PDF bytes or `fileLink` fields**.
- `services/{documentService.ts,documentSequenceService.ts,documentIssuanceService.ts}` — Reference snapshotting, batch validation (no N+1 queries), sequence locking, 5-stage recoverable issuance.
- `validators/documentValidator.ts`, `controllers/documentController.ts`, `routes/v2/documents.ts`.

## 3. Lifecycle & Snapshot Rules
- **`draft`:** Editable via partial `PATCH` (`expectedRevision` CAS), no `documentNumber`, deletable via atomic conditional `DELETE`. Draft creation accepts optional `Idempotency-Key`.
- **`issuance_pending`:** Locked against edits and deletion (`409 DOCUMENT_ISSUANCE_PENDING`); holds durable `issuanceState` intent and frozen snapshots.
- **`issued`:** Immutable financial data, issuer snapshot, recipient snapshot, line snapshots, branding asset refs, and `templateVersionId`. Never recalculated or overwritten by later master/company/branding/template changes.

## 4. Template Compatibility Contract (Phase 6 Seam)
- `createApp({ issuanceDeps: { templateResolver, clock, onStage } })` is an internal server/test-only seam unreachable over HTTP headers, query params, env flags, or body fields.
- Default production/dev `createApp()` passes **no** `templateResolver`, so `POST /api/v2/documents/:id/issue` fails closed (`503 ISSUANCE_NOT_AVAILABLE`).
- Phase 6 will plug the real published-template resolver into this contract and add rendering/PDF/print/sharing.

## 5. Action Semantics (Future Phases 6–10 — Not Implemented in Phase 5)
No PDF generator, print flow, WhatsApp sharing, email adapter, invoice editor UI, or document history UI is implemented in Phase 5.
