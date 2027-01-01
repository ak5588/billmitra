# Shared Document Architecture (Phase 8)

## One Collection, Strict Type Boundaries
All three V2 business document types share one MongoDB collection (`documents`) with immutable `type: 'invoice' | 'quotation' | 'challan'`, strict tenant scoping by `businessId`, and independent type-specific rules.

| Concern | Invoice | Quotation | Delivery Challan |
|---|---|---|---|
| Calculation engine | `INR_LINE_V1` | `INR_LINE_V1` (estimated only) | `CHALLAN_VAL_V1` (optional declared value) |
| Tax modes | `gst`, `non_gst` | `gst`, `non_gst` | `non_gst` only (GST rejected `400`) |
| Discounts | Item % / fixed | Item % / fixed | Forbidden (`400`) |
| Default FY prefix | `INV` | `QT` | `DC` |
| Type-specific fields | `{}` | `validityDate`, `referenceNumber`, `deliveryLeadTime` | `movementPurpose`, `movementPurposeCustom`, `dispatchDate`, `referenceNumber`, `transporterName`, `vehicleNumber`, `transportReference`, server valuation summary |
| Line valuation field | `unitRate` (forbidden: `declaredUnitValue`) | `unitRate` (forbidden: `declaredUnitValue`) | `declaredUnitValue` (optional, `null` vs `'0'`) |
| Template publish/assign | Enabled | Enabled (Phase 8) | Enabled (Phase 8) |
| Real issuance | **Blocked (`503 REAL_ISSUANCE_DISABLED`)** | **Blocked (`503 REAL_ISSUANCE_DISABLED`)** | **Blocked (`503 REAL_ISSUANCE_DISABLED`)** |

## Cross-Type & Cross-Tenant Enforcement
- `type` is immutable after draft creation; `PATCH` enforces stored `existing.type`.
- `GET /api/v2/documents?type=...` filters strictly at the MongoDB query level (default `'invoice'` for backward compatibility).
- `GET /:id`, `POST /:id/duplicate`, `GET /:id/preview`, and `DELETE /:id` accept optional `?type=` and return `404` on mismatch or cross-business access.
- `createRequestFingerprint` includes `type`, so reusing an `Idempotency-Key` across document types returns `409 IDEMPOTENCY_CONFLICT`.
- Template assignment rejects cross-type templates with `400 TEMPLATE_TYPE_MISMATCH`.
- Super Admin is denied (`403`) on all business document endpoints; business owners cannot alter assigned templates or sequence config.

## Independent Issuance Safety
`realIssuanceEnabled` remains hardcoded `false` in the default Express app for all document types and tax modes. Publishing/assigning a template or configuring a sequence never authorizes real issuance or allocates numbers.

## Shared Frontend Components Reused
- `CustomerSearch`, `CatalogItemSearch`, `QuickCreateCustomerDialog`, `QuickCreateItemDialog` (with optional `submitLabel`), `InvoiceTotalsCard` (invoice & quotation), `PdfCanvasViewer` (lazy locally bundled PDF.js).
- Unsaved-changes `beforeunload`, `F2` save, `Escape` discard confirmation, `Alt+C` / `Alt+I` quick focus.
- Note: Legacy `BrowserRouter` → `createBrowserRouter` in-app link blocking remains a separate unapproved decision documented in `PHASE_7_FINAL_VERIFICATION.md`.
