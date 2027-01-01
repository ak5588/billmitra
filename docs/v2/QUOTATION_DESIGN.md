# Quotation Design (Phase 8)

## Purpose
Commercial price proposals prepared by a Business Owner using BillMitra V2's unified document engine (`type: 'quotation'`), without booking revenue, creating tax liability, allocating official numbers, or modifying stock.

## Approved Scope (Phase 8)
- **Lifecycle:** Editable drafts only (`status: 'draft'`). No `sent`, `accepted`, `rejected`, `won`, `lost`, or conversion-to-invoice workflow.
- **Pricing Engine:** Reuses `INR_LINE_V1` (`decimal.js`, integer paise, GST-exclusive, GST-inclusive, item-level percentage/fixed discounts) to produce **estimated** totals only.
- **Tax Modes:** Supports `gst` and `non_gst` modes subject to the business's permitted tax configuration. Non-GST quotations render `Subtotal (Non-GST)` (never fake `Taxable Value: ₹0.00` / `Total GST: ₹0.00`).
- **Type-Specific Metadata (`typeDetails`):**
  - `validityDate` (optional `YYYY-MM-DD`, validated as a real calendar date)
  - `referenceNumber` (optional RFQ / enquiry reference, max 80 chars)
  - `deliveryLeadTime` (optional, max 80 chars)
  - Reuses top-level `terms` (commercial terms) and `notes`.
- **Forbidden Fields:** Rejects challan-only `movementPurpose`, `dispatchDate`, `transporterName`, `vehicleNumber`, `transportReference`, and line-level `declaredUnitValue` with HTTP `400`.
- **Templates & PDF Preview:** Super Admin may publish and assign validated `quotation` templates (lifting Phase 6 `PREVIEW_ONLY_DOCUMENT_TYPE` block). Owner preview (`GET /api/v2/documents/:id/preview?expectedRevision=N&type=quotation`) renders on-demand A4 portrait PDF with `DRAFT — NOT ISSUED` banner on every page and `ESTIMATED TOTAL` bar. Zero PDF persistence.
- **Numbering & Issuance Gate:** Independent `QT` financial-year sequence configurable by Super Admin (`PUT /api/v2/admin/businesses/:id/sequences/quotation`). Draft save, duplicate, preview, and blocked issue allocate **zero** sequence numbers. `POST /api/v2/documents/:id/issue` strictly returns `503 REAL_ISSUANCE_DISABLED`.

## Frontend Routes
- `/quotations` — DB-filtered draft list (`type=quotation`), search, pagination, Resume / Preview / Duplicate / Delete.
- `/quotations/new` & `/quotations/:id/edit` — Responsive desktop table + mobile cards, customer/item search, quick-create modals, debounced server calculation, `F2`/`Esc`/`Alt+C`/`Alt+I` shortcuts, `latestSnapshotRef` save-race guard, explicit save only.
- `/quotations/:id/preview` — Shared lazy `PdfCanvasViewer`.

## Deferred Beyond Phase 8
- Quotation-to-invoice conversion.
- Commercial workflow statuses (`sent`, `accepted`, `rejected`, expiry automation).
- Official quotation issuance (requires explicit owner activation).
