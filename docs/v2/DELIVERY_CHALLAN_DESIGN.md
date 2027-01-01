# Delivery Challan Design (Phase 8)

## Purpose
Quantity-first goods movement documents (`type: 'challan'`) supporting job work, goods transfer, return, and custom movements without GST tax treatment, commercial discounts, e-way bill generation, or inventory stock tracking.

## Approved Scope (Phase 8)
- **Lifecycle:** Editable drafts only (`status: 'draft'`). No delivery tracking, receiver confirmation, stock ledger, or invoice conversion.
- **Valuation Engine (`CHALLAN_VAL_V1`):** Dedicated pure calculator (`server/src/domain/documents/calculation/calculateChallan.ts`) completely separate from `INR_LINE_V1`.
  - Line field `declaredUnitValue` is optional (`null` = not declared, distinct from explicit `'0'`).
  - Server computes `declaredLineValuePaise` using `decimal.js` (`ROUND_HALF_UP` to 2 decimals / integer paise).
  - Document-level summary stored in `typeDetails`:
    - `valuationStatus`: `'none' | 'partial' | 'complete'`
    - `valuedLineCount`: integer
    - `unvaluedLineCount`: integer
    - `totalDeclaredValuePaise`: integer paise (or `null` when `'none'`)
  - Shared schema `totals` stays zeroed on challans for backward compatibility; UI list/editor/preview and PDF renderer **never** present a challan as a zero-value invoice.
- **Type-Specific Metadata (`typeDetails`):**
  - `movementPurpose`: `'job_work' | 'goods_transfer' | 'return' | 'other' | ''`
  - `movementPurposeCustom`: optional text when `movementPurpose === 'other'`
  - `dispatchDate`: optional `YYYY-MM-DD`
  - `referenceNumber`: optional job/PO reference
  - `transporterName`: optional
  - `vehicleNumber`: optional (uppercased in UI)
  - `transportReference`: optional LR / transport reference
  - Delivery address reuses `customerSnapshot.shippingAddress`.
- **Strict Rejection of Incompatible Fields:** HTTP `400` if a challan specifies `taxMode: 'gst'`, line `gstRate`, `priceIncludesGst: true`, non-`non_gst` `taxClassification`, line `discount`, or quotation-only `validityDate` / `deliveryLeadTime`.
- **Templates & PDF Preview:** Super Admin may publish and assign validated `challan` templates. Quantity-only challans hide price/tax/discount/total columns completely. Fully valued challans show `Total Declared Value`. Partially valued challans show `Valued Lines Subtotal (X/Y)` with an explicit honest note. Every page repeats `DRAFT — NOT ISSUED`. Zero PDF persistence.
- **Numbering & Issuance Gate:** Independent `DC` financial-year sequence configurable by Super Admin. Zero allocation during draft/preview/blocked issue. `POST /api/v2/documents/:id/issue` strictly returns `503 REAL_ISSUANCE_DISABLED`.

## Frontend Routes
- `/challans` — DB-filtered draft list (`type=challan`), displays purpose, dispatch/vehicle info, and honest valuation (`Qty only`, `₹X Declared value`, or `₹X (Y/Z lines valued)`).
- `/challans/new` & `/challans/:id/edit` — Quantity-first responsive desktop table + mobile cards, optional `declaredUnitValue` per line (empty sends `null`, `'0'` sends explicit zero), NO GST/discount controls, `F2`/`Esc`/`Alt+C`/`Alt+I`, `latestSnapshotRef` save-race guard, ambiguous create-key reuse guard.
- `/challans/:id/preview` — Shared lazy `PdfCanvasViewer`.

## Deferred Beyond Phase 8
- Statutory challan GST treatment / Rule 55 legal sign-off.
- E-way bill generation, delivery confirmation, return reconciliation, stock movement.
- Official challan issuance.
