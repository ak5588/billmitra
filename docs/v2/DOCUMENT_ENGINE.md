# BillMitra V2 — Shared Document Engine (Phase 5 As-Built)

**Status:** Core backend domain engine implemented & integration-tested. Phase 6 connects `resolveAssignedTemplateVersion` while keeping **`realIssuanceEnabled: false`** until Phase 7 + GST statutory review + explicit activation approval.  
**See also:** [GST_CALCULATION_SPEC.md](GST_CALCULATION_SPEC.md), [DOCUMENT_NUMBERING_AND_RECOVERY.md](DOCUMENT_NUMBERING_AND_RECOVERY.md), [TEMPLATE_SYSTEM_DESIGN.md](TEMPLATE_SYSTEM_DESIGN.md), [PHASE_5_IMPLEMENTATION_REPORT.md](PHASE_5_IMPLEMENTATION_REPORT.md), [PHASE_6_IMPLEMENTATION_REPORT.md](PHASE_6_IMPLEMENTATION_REPORT.md).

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

## 4. Independent Real-Issuance Gate & Template Contract (Phase 6 Connected)
- `createApp({ issuanceDeps: { realIssuanceEnabled, templateResolver, clock, onStage } })` is an internal server/test-only seam unreachable over HTTP headers, query params, env flags, body fields, or tenant settings.
- In Phase 6, `resolveAssignedTemplateVersion` is wired as `templateResolver` in `server/src/app.ts`, while **`realIssuanceEnabled: false`** remains hardcoded server-side. Real production invoice issuance continues returning `503 REAL_ISSUANCE_DISABLED` until explicit activation after Phase 7 invoice workflow and qualified GST statutory review.
- Missing `templateResolver` independently returns `503 TEMPLATE_RESOLVER_NOT_CONFIGURED`.
- Phase boundaries preserved: **Phase 6** = templates/registry/PDF adapter (complete), **Phase 7** = invoice UI, **Phase 8** = quotation/challan workflows, **Phase 9** = document history, **Phase 10** = print/download/sharing.

## 5. Action Semantics (Future Phases 7–10 — Not Implemented Yet)
Phase 6 implements server-side on-demand synthetic PDF previews (`pdfmake@0.3.16`, zero disk storage) via `RenderDocumentDTO`. Production document PDF download, print flow, WhatsApp sharing, email adapter, invoice editor UI, and document history UI remain deferred to Phases 7–10.
