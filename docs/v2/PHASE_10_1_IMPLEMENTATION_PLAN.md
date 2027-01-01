# BillMitra V2 — Phase 10.1 Implementation Plan: Controlled Document Completion Workflow

**Status:** **PROPOSAL ONLY — NOT IMPLEMENTED, NOT AUTHORIZED.**
**Constraint:** Do **not** enable `realIssuanceEnabled` in production or start Phase 10.1 until explicit owner review, statutory GST sign-off, and approval of this plan.

---

## 1. Current Architecture Audit (Baseline)
The Phase 5 standalone-MongoDB-safe 5-stage recoverable issuance engine (`server/src/services/documentIssuanceService.ts`) is **already built for invoices** and includes:
- Stage A: Prerequisite validation (`expectedRevision`, non-empty lines, recipient name, `loadValidatedBusinessTaxConfig(..., { strictForIssuance: true })`, assigned published template, exact server recalculation with `allowZeroQuantity: false`, FY sequence existence & ceiling check).
- Stage B: Atomic `draft -> issuance_pending` CAS transition with durable `issuanceState` (`intentId`, `acceptedDate`, `financialYear`, `sequenceKey`, `idempotencyKey`, `requestFingerprint`, `stage: 'intent_saved'`).
- Stage C: Strict fencing (`sequenceVersion` read → fresh doc read → CAS reserve on exact `sequenceVersion` & `pendingReservation: null`). Never decrements `lastAllocated`.
- Stage D: Atomic `issuance_pending -> issued` CAS transition with frozen `issuerSnapshot`, `brandingAssetIds`, `templateVersionId`, `lines`, `totals`, `documentNumber`, `documentDate`, and `financialYear`.
- Stage E: Positive-evidence cleanup (`clearSequenceReservationIfFinalized` / `clearSequenceReservationIfSuperseded`).

### What currently blocks completion
1. **Server gate:** `server/src/app.ts` hardcodes `realIssuanceEnabled: false` (`503 REAL_ISSUANCE_DISABLED`).
2. **Document type restriction:** `documentIssuanceService.ts` line 104 enforces `if (doc.type !== 'invoice') throw HttpError(403, ..., 'DOCUMENT_TYPE_NOT_ENABLED')`.
3. **Challan calculation path:** `issueDocument` currently routes through `calculateDocument(...)` (GST/priced math). Delivery challans use quantity-first / optional declared valuation (`CHALLAN_VAL_V1`, zero GST/discounts) and require a dedicated challan finalization branch before enabling challan completion.
4. **Cross-type guard:** `POST /api/v2/documents/:id/issue` should accept and enforce `expectedType` (`?type=` or body) matching the stored `doc.type`, matching `GET`/`PATCH`/`DELETE`.
5. **Frontend UX:** `InvoiceIssueConfirmation.tsx` is currently an informational banner only. There is no **Complete Invoice** / **Complete Quotation** / **Complete Challan** button, confirmation modal, or completion success screen, and `invoiceDraftService.issueInvoice` is currently unused.

---

## 2. Proposed Phase 10.1 Scope (Once Approved)

### A. Complete Buttons & Safe Pre-Completion Flow
- Add explicit primary action buttons on saved previews and/or editor headers (only when server capabilities explicitly allow completion):
  - **Complete Invoice** (`invoice`)
  - **Complete Quotation** (`quotation`)
  - **Complete Challan** (`challan`)
- **Dirty-state guard:** If the editor has unsaved changes, clicking Complete saves first (`Save & Verify`), displays validation errors inline, and stops if saving fails. Never issue stale/unsaved form state.
- **Final Confirmation Modal** (distinct per document type):
  - Displays party name, tax mode, line count, authoritative total (or declared value / *"Quantity only"* for challans), assigned template name/version, and next-number preview disclaimer (never reserves a number before confirmation!).
  - Clear warning that completion assigns an **official sequential FY number** and locks the record as **immutable** (cannot be edited or deleted; corrections require a separate future workflow).
  - Double-click / `submittingRef` guard + stable per-intent `Idempotency-Key` stored in component memory.

### B. Backend Extensions (Minimal & Safe)
1. **Separate activation controls per document type & environment (defaulting strictly to `false`):**
   - Replace single boolean check with explicit server-only capability flags derived from validated environment/config (never modifiable via client request or owner API):
     - `enableInvoiceIssuance` (requires GST statutory review sign-off for GST mode; non-GST separately configurable)
     - `enableQuotationIssuance` (explicit approval)
     - `enableChallanIssuance` (explicit approval + `CHALLAN_VAL_V1` finalization branch)
   - Expose read-only booleans in `GET /api/v2/documents/config` so the UI only enables Complete buttons when the server genuinely permits that document type.
   - Keep `503 REAL_ISSUANCE_DISABLED` whenever the specific capability is `false`.
2. **Type-specific Stage A/B finalization:**
   - **Invoice:** Existing `calculateDocument(..., { allowZeroQuantity: false })` + `strictForIssuance: true` GST checks.
   - **Quotation:** Reuse `calculateDocument` with `quotation` rules; do not apply invoice-only GST registration blockers if owner approves non-GST/estimated quotes; freeze `validityDate`, `referenceNumber`, `deliveryLeadTime`.
   - **Challan:** Dedicated `CHALLAN_VAL_V1` finalization branch verifying non-empty lines, `quantity > 0`, valid `movementPurpose` (`movementPurposeCustom` if `'other'`), zero GST/discounts, and optional declared valuation summary.
3. **Cross-type enforcement:** Pass `expectedType` into `issueDocument` and return `404` on mismatch.
4. **Independent sequences:** Already implemented in `DocumentSequence` (`INV`, `QT`, `DC` per business & Indian FY in `Asia/Kolkata`, `sequenceVersion` CAS fencing, permanent lock after first reservation). Verify admin configuration UI covers all 3 types cleanly.
5. **Duplicate issuance prevention:** Existing `issueIdempotencyKey` + `issueRequestFingerprint` + atomic `draft -> issuance_pending -> issued` CAS already prevent double allocation. Extend `phase10_1` tests to cover concurrent Complete clicks across all 3 document types.

### C. Completion Success Screen & Immediate Actions
After `POST /api/v2/documents/:id/issue` returns `200 { status: 'issued', document }`:
- Navigate to a dedicated **Completion Success / Issued View** (e.g., `/documents/history/:id?type=<type>&completed=1` or `/documents/:id/completed`) displaying:
  - Official document number (e.g., `INV/26-27/00001`), official India business date, FY code, and immutable status badge.
  - Prominent **`DocumentActionBar`** immediately ready for **Preview Historical PDF**, **Print** (`Alt+P`), **Download** (`Alt+D`), **WhatsApp**, and **Email** — with **no draft confirmation checkbox** needed because `status === 'issued'`.
  - Quick links: **Create Another**, **Duplicate to New Draft**, **View Document History**.
- If response returns `issuance_pending` or network timeout occurs:
  - Show honest recovery notice (*"Issuance is pending confirmation. Do not create a duplicate document."*), preserve the exact `Idempotency-Key` in memory, offer a safe **Retry Status Check / Resume** button, and keep Print/Download/Share disabled until confirmed `issued`.

### D. Keyboard-Friendly Workflow
- Keep `F2` = **Save Draft** in editors (never accidentally triggers irreversible issuance!).
- Propose **`Ctrl+Enter`** or **`Alt+Shift+I`** *only* to open the **Final Confirmation Modal** (never bypassing confirmation), with `Enter` confirming inside the modal only when focused explicitly on the confirm button and `Esc` cancelling cleanly.
- Maintain `Alt+P` / `Alt+D` on the completion success & preview screens.

### E. Safe Testing Architecture (Zero Production/Dev DB Pollution)
1. **Automated isolated test suite (`phase10_1.test.ts`):**
   - Connects strictly to an ephemeral `billmitra_phase10_1_test_<pid>_<ts>` database (dropped in `after()`).
   - Instantiates `createApp({ config, issuanceDeps: { realIssuanceEnabled: true, templateResolver: ... } })` **in-process only** — never reads a runtime override header or query param and never flips production defaults.
   - Verifies: single-number allocation, concurrent retries, `issuance_pending` recovery, immutable snapshot preservation after template retirement & master edits, exact `DocumentActionBar` server flags (`print/download/share: true`), `X-BillMitra-Filename` (`Invoice-INV-26-27-00001.pdf`), zero `server/uploads/` persistence, and default `createApp()` returning `503 REAL_ISSUANCE_DISABLED`.
2. **Optional isolated manual browser E2E sandbox (owner-approved only):**
   - Run a separate temporary MongoDB database (e.g., `billmitra_issuance_sandbox`) + separate dev port with an explicit local CLI flag — **never** connected to `billmitra` — and delete the sandbox DB after manual acceptance.
   - Visually inspect completed real PDFs (no `DRAFT` watermark) for all 3 document types and both GST/non-GST invoices.

---

## 3. Explicit Owner Decisions Required Before Implementing Phase 10.1
1. Approve separate per-type server activation flags (Invoice GST, Invoice Non-GST, Quotation, Challan) — all defaulting to `false`.
2. Approve whether **Quotation** and **Challan** completion should be enabled in the same phase as **Invoice**, or **Invoice first**.
3. Confirm keyboard shortcut to *open* the completion confirmation modal (while keeping `F2` strictly for Save Draft).
4. Confirm whether the completion success screen should reuse `/documents/history/:id?completed=1` or have its own route.
5. Confirm separate **GST statutory review** status before enabling GST invoice issuance in production (Phase 12 gate).
