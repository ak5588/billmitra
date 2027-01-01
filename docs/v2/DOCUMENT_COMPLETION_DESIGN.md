# BillMitra V2 — Document Completion Design (Phase 10.1)

## Shared Completion Architecture
All three document types (**Invoice**, **Quotation**, **Delivery Challan**) share one standalone-MongoDB-safe 5-stage recoverable completion engine in `server/src/services/documentIssuanceService.ts`:

```text
draft ──(Stage B: intent_saved)──▶ issuance_pending ──(Stage C: reserve)──▶ number_reserved ──(Stage D: finalize)──▶ issued ──(Stage E: cleanup)
```

No conflicting `completed` status is introduced; the stored lifecycle strictly remains `draft → issuance_pending → issued`. The UI describes an `issued` document as completed.

## Type-Specific Finalization Branches
| Document Type | Calculator | Required Checks | Sequence Prefix (Normal / Sandbox) |
| :--- | :--- | :--- | :--- |
| Invoice (`gst` / `non_gst`) | `calculateDocument` (`INR_LINE_V1`, `allowZeroQuantity: false`) | Non-empty lines, recipient name, strict business GST config, assigned published invoice template | `INV` / `TINV` |
| Quotation (`gst` / `non_gst`) | `calculateDocument` (`INR_LINE_V1`, `allowZeroQuantity: false`) | Non-empty lines, recipient name, strict GST config only when `taxMode === 'gst'`, preserves `validityDate`, `referenceNumber`, `deliveryLeadTime` | `QT` / `TQT` |
| Delivery Challan | `calculateChallanValuation` (`CHALLAN_VAL_V1`, `allowZeroQuantity: false`) | Non-empty lines, recipient name, valid `movementPurpose` (`movementPurposeCustom` if `'other'`), zero GST/discounts, preserves `none`/`partial`/`complete` and explicit `0` valuation | `DC` / `TDC` |

## Frontend Workflow (`client/src/features/document-completion/`)
- All three editors expose **Cancel**, **Save Draft**, **Save & Preview**, and **Complete Invoice / Quotation / Challan** (disabled with explicit reason when server issuance is locked).
- **Save-first flow:** Clicking Complete on an unsaved/dirty draft opens `DocumentCompletionDialog` asking to **Save & Review** first; editing invalidates any previous review summary.
- **Keyboard contract:** `F2` remains **Save Draft**. `Ctrl+Enter` opens the completion confirmation modal (ignored when unavailable, busy, composing, in `<textarea>`, repeating, or another dialog is open) and **never** auto-confirms issuance. Initial focus sits on **Cancel**.
- **Completion success:** Reuses `/documents/history/:id?type=<type>&completed=1` (presentation-only; verified strictly against authoritative `doc.status === 'issued'`). Displays official number, date, summary, **5 primary actions** (`Preview`, `Print`, `Download`, `WhatsApp`, `Email` — none auto-triggered), **View Document History**, and the matching **Create New** link.
- **Reliability & idempotency:** Stable per-intent `Idempotency-Key`, `sequenceVersion` CAS fencing, positive-evidence reservation cleanup, immutable `issuerSnapshot` / `brandingAssetIds` / `templateVersionId`, and backward-compatible invoice `requestFingerprint`.
