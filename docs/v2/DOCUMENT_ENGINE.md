# Shared document engine — proposed specification

## Design goal
Invoice, quotation and delivery challan use the same domain infrastructure and reusable editor, with type-specific rules. Never equate a challan with a tax invoice. Approved rules/fields are versioned and linked to templates; no permanent PDF.

## Document lifecycle (proposed P06/P17, O03 approval)
```mermaid
stateDiagram-v2
    [*] --> Draft: create
    Draft --> Draft: update/review
    Draft --> Issued: validate + number + snapshot
    Issued --> Cancelled: reviewed cancellation
    Draft --> [*]: discard if allowed
    Issued --> Draft: duplicate as NEW record
```
Draft saves must not reserve issued numbers unless explicitly approved. Distinguish Save Draft and Issue/Finalize visibly; document actions on unsaved data require explicit preview/draft label or save/finalize first, not hidden issuance. Issue locks company/customer/item snapshots, calculated totals, numbering, template version, asset refs and calculation/render version. Prevent double clicks, keyboard repeats and network retries from issuing twice. Draft editing uses revision checks. Finalized modifications must use approved correction/cancellation protocol, never silently overwrite a historical number. If conversion/duplication approved, new draft has new id, source reference, no issued number and reviewed current defaults; avoid converting non-priced challan into fictional prices. Quote acceptance and payment tracking are not implicitly implemented.

## Inputs and calculations (P08; engineering candidate, not tax advice)
No current statutory tax rule/rate is asserted by this document. During Phase 5 verify legal requirements using current official GST references and qualified review; do not publish a generic calculator as GST-compliant. Confirm treatment of registrations, place of supply, exempt/nil/zero-rated/non-GST cases, reverse charge/cess if applicable, invoice vs challan rules, classification and rounding. Unsupported cases should be explicitly blocked or labeled outside initial scope, not silently approximated. Never hardcode '18%' or a fixed rate list as statutory truth. GST mode only when issuer/transaction is eligible; non-GST mode must not show GST collected. Do not infer place of supply solely from customer address for every transaction.

Recommended implementation:
- Decimal quantities/rates/percentages validated against precision and limits (no NaN, Infinity, negative inputs unless specifically supported); use exact decimal arithmetic, persist final monetary values in paise or reviewed Decimal128.
- Item-level rate and tax class; tax-exclusive vs tax-inclusive pricing explicit. Exempt/zero-rate differ in classification even if amounts equal. Allow per-line discount when approved, with bounded percent/amount, no discount below zero. Document-level adjustments only after approved allocation rule.
- For simple taxable exclusive line: gross = quantity × rate; discounted amount = gross − approved pre-tax discount; taxable base = discounted amount; tax = base × GST rate / 100; total = base + tax. For simple taxable inclusive line: discounted gross contains tax; base = gross / (1 + r/100); tax = gross − base; total = gross. This is arithmetic illustration, not universal legal treatment.
- For non-GST line: final = discounted gross, zero GST components; exempt lines in GST invoice separately tracked.
- Under approved intra-state scenario split GST into CGST/SGST as applicable; inter-state scenario IGST, never both. UTGST, special supplies and cess require explicit decision.
- Choose one documented rounding policy before implementation: candidate quantize line extended value to paise; calculate components with deterministic decimal rounding; allocate residual paisa consistently so line totals and document totals reconcile. Do not round arbitrary intermediate floats on client and server differently. Grand total = sum line totals + approved round-off. Round-off shown explicitly.
- Server recomputes all values on save/issue and returns definitive totals. Client previews the same specification using identical tested fixtures; accept server response as final. Store calculationVersion and inputs/outputs in finalized snapshot; read historical outputs rather than recalculating.
- Example arithmetic fixtures (exclusive, hypothetical 18%): qty 2 × ₹500 = ₹1000; no discount, tax ₹180, total ₹1180. Inclusive ₹1180 at hypothetical 18% -> base ₹1000, tax ₹180. Non-GST ₹1000 -> tax ₹0. Test mixed rows, zero rates, fractional quantities and one-paisa residuals. These are test fixtures, not advice about applicable GST rates.

## Type-specific requirements and validation (proposed exact fields)
| Type | Expected inputs | Special behavior |
|---|---|---|
| Invoice | Date, issuer, recipient, lines, tax context/totals, terms; required fields per reviewed tax rules | GST/non-GST modes; exact lawful issue rules; not a payment receipt |
| Quotation | Date, recipient, description/quantity/rates, price indication, tax treatment where applicable; optional validity/terms | Clearly labeled quotation, not invoice; counts separate |
| Delivery challan | Date, dispatching/recipient details, delivery address, items/quantities/units, purpose/reference, transport fields where applicable | Distinct type-specific tax/value/required details reviewed; no assumption it is always zero-tax or price-free |

## Document numbering (P07, O03)
Recommend independent per-business + per-document-type sequence and optional Indian financial-year series (April–March subject to review). Example display only: INV/2026-27/0001, QT/2026-27/0001, DC/2026-27/0001. Confirm statutory constraints, max length/character set, financial year/timezone, backdating, prefixes, correction and gap policy. Server sequence atomic with unique index and idempotent issuance; date/period derived on server from validated issue date. Never calculate next number from client list or overwrite by same number. If gap possible after failed reservation, retain trace and never silently recycle. Transaction or approved recoverable reservation; test simultaneous issuance across tabs/processes.

## Templates
- Admin-controlled registry with one fixed version per business/type. Known renderer keys plus validated configuration; no arbitrary template scripting/uploaded executable markup. Preview safe synthetic data. Optional fields/columns never hide mandatory fields.
- Published versions and assets immutable; new versions distinct (e.g. professional/v2). Current assigned version used for new draft preview; at issue freeze the resolved version and effective configuration. If assignment changes during editing, show appropriate re-preview before issuance; existing issued docs never change.
- Store snapshots of printable issuer/recipient/address/tax info, lines, inputs, totals, terms and immutable logo/signature references; no reference-only calculation from live master. Missing legacy metadata disclosed; don't invent.
- Render source is canonical data + versioned template. Ideally preview/print/download/email use one renderer or a tested common layout contract; enforce semantic and visual parity, page-break behavior and fonts. Do not retain current divergent preview/server layouts without a migration plan.
- Evaluate PDFKit/pdfmake/other structured option vs existing Puppeteer with representative test documents, A4, multi-page tables, long names, INR, user-required scripts (Hindi/Gujarati if approved), fonts/licenses, page headers/footers, asset safety, memory/concurrency and cold-start. Do not select purely by package popularity. Prefer selectable text over single page screenshots; no scaling long bill until illegible. Keep old renderer until compatibility tests pass.

## Action semantics
| Action | Behavior |
|---|---|
| View | Fetch tenant-authorized saved data and canonical rendering; no automatic file persisted. |
| Download | Generate bytes on-demand and stream/blob; sanitize filename, application/pdf, private/no-store; release resources. |
| Print | Print canonical page/PDF with print styles and no application chrome; browser dialog is normal. Silent print not promised. |
| WhatsApp | If Web Share API supports files on device, prepare a PDF File and share under valid user gesture (prefetch or explicit ready/share if necessary); let OS choose app/recipient. Otherwise offer download + wa.me prefilled text/number with instructions for manual attachment. No public link to private PDF; no automation, fake delivery or paid API. |
| Email | When approved/verified HTTP provider configured, generate PDF in memory, send to validated confirmed recipient and report provider accepted/failure/unknown, not delivered unless confirmed. Otherwise download and open mailto draft/manual attach; never claim attachment auto-added. No invoice save dependency on provider. |

PDF generation must not run on save unless explicitly requested for preview/share and only in memory. Use bounded concurrency, cancellation, safe escaped text and vetted images/fonts; block remote fetch/SSRF, closed browser/page handles if applicable. Save success survives render/email failure. User can retry the action without creating another document or changing its number.
