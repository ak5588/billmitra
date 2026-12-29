# BillMitra V2 — Declarative JSON Template Import Guide

Super Admin can create and customize A4 document templates **without deploying code** using **Admin → Templates → Import JSON** (`POST /api/v2/admin/templates/validate`, `/preview`, and `POST /api/v2/admin/templates`).

---

## 1. Workflow

1. Navigate to **Admin → Templates → Import JSON** (`/admin/templates/import`).
2. Enter a clear human-readable template **Name** (1–120 chars).
3. Paste or upload a `.json` file conforming to [TEMPLATE_JSON_SCHEMA.md](TEMPLATE_JSON_SCHEMA.md).
4. Click **Validate JSON** — errors list exact JSON paths (e.g., `sections[4].type`, `theme.primaryColor`).
5. Click **Preview PDF** — renders a **synthetic dummy-data** PDF with the amber preview banner (never uses real business/customer/document data).
6. Click **Save Draft** — persists as a `draft` (`versionNumber: 1`, or next sequential version if `templateKey` already exists).
7. Open the draft in **Template Details**, run final visual inspection, and click **Publish** *(invoice templates only in Phase 6 — `quotation` and `challan` are preview-only until Phase 8)*.
8. Assign the published invoice version to the target business under **Admin → Businesses → [Business] → Document Templates**.

---

## 2. Valid Examples (Verified Against `validateDeclarativeTemplateConfig`)

### Example 1 — Standard Invoice (`invoice-standard`)

```json
{
  "schemaVersion": 1,
  "templateKey": "invoice-standard",
  "documentType": "invoice",
  "rendererKey": "declarative-layout",
  "rendererVersion": 1,
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "marginsPt": { "top": 28, "right": 28, "bottom": 36, "left": 28 }
  },
  "theme": {
    "primaryColor": "#172554",
    "secondaryColor": "#2563EB",
    "accentSoftColor": "#EFF6FF",
    "borderColor": "#CBD5E1",
    "textColor": "#0F172A",
    "mutedTextColor": "#475569",
    "fontFamily": "Roboto",
    "baseFontSize": 8.5,
    "headingFontSize": 16,
    "tableHeaderStyle": "filled",
    "borderStyle": "lightHorizontal",
    "rowPaddingPt": 4
  },
  "branding": {
    "showLogo": true,
    "logoMaxWidthPt": 58,
    "showSignature": true,
    "showStamp": true,
    "showPaymentQr": true,
    "qrSizePt": 56
  },
  "columns": [
    { "key": "srNo", "label": "#", "widthWeight": 7, "align": "center" },
    { "key": "item", "label": "Item & Description", "widthWeight": 38, "align": "left" },
    { "key": "hsnSac", "label": "HSN/SAC", "widthWeight": 14, "align": "center" },
    { "key": "qty", "label": "Qty", "widthWeight": 12, "align": "right" },
    { "key": "unit", "label": "Unit", "widthWeight": 10, "align": "center" },
    { "key": "rate", "label": "Rate", "widthWeight": 15, "align": "right" },
    { "key": "discount", "label": "Disc.", "widthWeight": 12, "align": "right" },
    { "key": "taxRate", "label": "GST %", "widthWeight": 12, "align": "right" },
    { "key": "taxAmount", "label": "Tax", "widthWeight": 15, "align": "right" },
    { "key": "total", "label": "Total", "widthWeight": 19, "align": "right" }
  ],
  "sections": [
    { "type": "companyHeader", "visible": true, "layout": "logo-left" },
    { "type": "documentInformation", "visible": true },
    { "type": "customerDetails", "visible": true },
    { "type": "itemTable", "visible": true },
    { "type": "taxSummary", "visible": true },
    { "type": "grandTotal", "visible": true },
    { "type": "amountInWords", "visible": true },
    { "type": "bankDetails", "visible": true, "condition": "whenHasBankDetails" },
    { "type": "terms", "visible": true, "condition": "whenHasTerms" },
    { "type": "signature", "visible": true }
  ],
  "showPageNumbers": true,
  "footerText": "Subject to standard commercial terms."
}
```

### Example 2 — Customized Industrial Invoice (`invoice-industrial-code`)

```json
{
  "schemaVersion": 1,
  "templateKey": "invoice-industrial-code",
  "documentType": "invoice",
  "rendererKey": "industrial-invoice",
  "rendererVersion": 1,
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "marginsPt": { "top": 28, "right": 28, "bottom": 36, "left": 28 }
  },
  "theme": {
    "primaryColor": "#0F172A",
    "secondaryColor": "#1E40AF",
    "accentSoftColor": "#F1F5F9",
    "borderColor": "#94A3B8",
    "textColor": "#0F172A",
    "mutedTextColor": "#334155",
    "fontFamily": "Roboto",
    "baseFontSize": 8,
    "headingFontSize": 15,
    "tableHeaderStyle": "tinted",
    "borderStyle": "fullGrid",
    "rowPaddingPt": 3.5
  },
  "branding": {
    "showLogo": true,
    "logoMaxWidthPt": 58,
    "showSignature": true,
    "showStamp": true,
    "showPaymentQr": true,
    "qrSizePt": 56
  },
  "columns": [
    { "key": "srNo", "label": "#", "widthWeight": 7, "align": "center" },
    { "key": "item", "label": "Item & Description", "widthWeight": 38, "align": "left" },
    { "key": "hsnSac", "label": "HSN/SAC", "widthWeight": 14, "align": "center" },
    { "key": "qty", "label": "Qty", "widthWeight": 12, "align": "right" },
    { "key": "unit", "label": "Unit", "widthWeight": 10, "align": "center" },
    { "key": "rate", "label": "Rate", "widthWeight": 15, "align": "right" },
    { "key": "discount", "label": "Disc.", "widthWeight": 12, "align": "right" },
    { "key": "taxRate", "label": "GST %", "widthWeight": 12, "align": "right" },
    { "key": "taxAmount", "label": "Tax", "widthWeight": 15, "align": "right" },
    { "key": "total", "label": "Total", "widthWeight": 19, "align": "right" }
  ],
  "sections": [
    { "type": "companyHeader", "visible": true, "layout": "logo-left" },
    { "type": "documentInformation", "visible": true },
    { "type": "customerDetails", "visible": true },
    { "type": "itemTable", "visible": true },
    { "type": "taxSummary", "visible": true },
    { "type": "grandTotal", "visible": true },
    { "type": "amountInWords", "visible": true },
    { "type": "bankDetails", "visible": true, "condition": "whenHasBankDetails" },
    { "type": "terms", "visible": true, "condition": "whenHasTerms" },
    { "type": "signature", "visible": true }
  ],
  "showPageNumbers": true,
  "footerText": "Subject to standard commercial terms."
}
```

### Example 3 — Quotation Preview Foundation (`quotation-standard`)

```json
{
  "schemaVersion": 1,
  "templateKey": "quotation-standard",
  "documentType": "quotation",
  "rendererKey": "declarative-layout",
  "rendererVersion": 1,
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "marginsPt": { "top": 28, "right": 28, "bottom": 36, "left": 28 }
  },
  "theme": {
    "primaryColor": "#172554",
    "secondaryColor": "#2563EB",
    "accentSoftColor": "#EFF6FF",
    "borderColor": "#CBD5E1",
    "textColor": "#0F172A",
    "mutedTextColor": "#475569",
    "fontFamily": "Roboto",
    "baseFontSize": 8.5,
    "headingFontSize": 16,
    "tableHeaderStyle": "filled",
    "borderStyle": "lightHorizontal",
    "rowPaddingPt": 4
  },
  "branding": {
    "showLogo": true,
    "logoMaxWidthPt": 58,
    "showSignature": true,
    "showStamp": true,
    "showPaymentQr": false,
    "qrSizePt": 56
  },
  "columns": [
    { "key": "srNo", "label": "#", "widthWeight": 7, "align": "center" },
    { "key": "item", "label": "Item & Description", "widthWeight": 38, "align": "left" },
    { "key": "hsnSac", "label": "HSN/SAC", "widthWeight": 14, "align": "center" },
    { "key": "qty", "label": "Qty", "widthWeight": 12, "align": "right" },
    { "key": "unit", "label": "Unit", "widthWeight": 10, "align": "center" },
    { "key": "rate", "label": "Rate", "widthWeight": 15, "align": "right" },
    { "key": "discount", "label": "Disc.", "widthWeight": 12, "align": "right" },
    { "key": "taxRate", "label": "GST %", "widthWeight": 12, "align": "right" },
    { "key": "taxAmount", "label": "Tax", "widthWeight": 15, "align": "right" },
    { "key": "total", "label": "Total", "widthWeight": 19, "align": "right" }
  ],
  "sections": [
    { "type": "companyHeader", "visible": true, "layout": "logo-left", "title": "QUOTATION" },
    { "type": "documentInformation", "visible": true },
    { "type": "customerDetails", "visible": true },
    { "type": "itemTable", "visible": true },
    { "type": "taxSummary", "visible": true },
    { "type": "grandTotal", "visible": true },
    { "type": "amountInWords", "visible": true },
    { "type": "terms", "visible": true, "condition": "whenHasTerms" },
    { "type": "signature", "visible": true }
  ],
  "showPageNumbers": true,
  "footerText": "Quotation preview foundation — not a tax invoice."
}
```

### Example 4 — Delivery Challan Preview Foundation (`challan-standard`)

```json
{
  "schemaVersion": 1,
  "templateKey": "challan-standard",
  "documentType": "challan",
  "rendererKey": "declarative-layout",
  "rendererVersion": 1,
  "page": {
    "size": "A4",
    "orientation": "portrait",
    "marginsPt": { "top": 28, "right": 28, "bottom": 36, "left": 28 }
  },
  "theme": {
    "primaryColor": "#172554",
    "secondaryColor": "#2563EB",
    "accentSoftColor": "#EFF6FF",
    "borderColor": "#CBD5E1",
    "textColor": "#0F172A",
    "mutedTextColor": "#475569",
    "fontFamily": "Roboto",
    "baseFontSize": 8.5,
    "headingFontSize": 16,
    "tableHeaderStyle": "filled",
    "borderStyle": "lightHorizontal",
    "rowPaddingPt": 4
  },
  "branding": {
    "showLogo": true,
    "logoMaxWidthPt": 58,
    "showSignature": true,
    "showStamp": true,
    "showPaymentQr": false,
    "qrSizePt": 56
  },
  "columns": [
    { "key": "srNo", "label": "#", "widthWeight": 8, "align": "center" },
    { "key": "item", "label": "Goods / Job-Work Description", "widthWeight": 50, "align": "left" },
    { "key": "hsnSac", "label": "HSN/SAC", "widthWeight": 16, "align": "center" },
    { "key": "qty", "label": "Qty", "widthWeight": 14, "align": "right" },
    { "key": "unit", "label": "Unit", "widthWeight": 12, "align": "center" }
  ],
  "sections": [
    { "type": "companyHeader", "visible": true, "layout": "logo-left", "title": "DELIVERY CHALLAN" },
    { "type": "documentInformation", "visible": true },
    { "type": "customerDetails", "visible": true },
    { "type": "itemTable", "visible": true },
    { "type": "terms", "visible": true, "condition": "whenHasTerms" },
    { "type": "signature", "visible": true }
  ],
  "showPageNumbers": true,
  "footerText": "Delivery challan preview foundation — Phase 8 final fields pending."
}
```
