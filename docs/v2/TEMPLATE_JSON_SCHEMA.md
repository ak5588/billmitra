# BillMitra V2 — Declarative Template JSON Schema (`schemaVersion: 1`)

**Validator:** `server/src/domain/rendering/schema/templateConfigSchema.ts`
**Max payload size:** `65,536` bytes (`64 KiB` UTF-8)
**Max nesting depth:** `6`
**Max sections:** `20`

---

## 1. Top-Level Fields (Strict Allowlist — Unknown Keys Rejected)

| Field | Type | Required | Rules |
|---|---|---|---|
| `schemaVersion` | integer | Yes | Must be `1`. |
| `templateKey` | string | Yes | `3..64` lowercase alphanumeric/hyphen (`^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$`). Immutable per draft/family. |
| `documentType` | enum | Yes | `"invoice" \| "quotation" \| "challan"`. Immutable per family; must be supported by selected renderer. |
| `rendererKey` | string | Yes | Lowercase registered renderer key (`"declarative-layout"` or `"industrial-invoice"`). |
| `rendererVersion` | integer | Yes | Positive integer matching a registered version (currently `1`). |
| `page` | object | No | `{ size: "A4", orientation: "portrait", marginsPt: { top, right, bottom, left } }`. Top/right/left `18..72` pt; bottom `24..80` pt. |
| `theme` | object | No | Hex colors (`#RRGGBB`), `fontFamily: "Roboto"`, `baseFontSize: 7..11`, `headingFontSize: 12..22`, `tableHeaderStyle: "filled" \| "tinted" \| "minimal"`, `borderStyle: "lightHorizontal" \| "fullGrid" \| "minimal"`, `rowPaddingPt: 2..10`. |
| `branding` | object | No | `showLogo`, `logoMaxWidthPt (30..140)`, `showSignature`, `showStamp`, `showPaymentQr`, `qrSizePt (40..100)`. |
| `columns` | array | Yes | `1..11` unique allowlisted column objects `{ key, label (1..32 chars), widthWeight (1..60), align ("left" \| "center" \| "right") }`. |
| `sections` | array | Yes | `1..20` section objects `{ type, visible, layout?, condition?, title? (<=60 chars) }`. |
| `showPageNumbers` | boolean | No | Default `true` (`Page X of Y`). |
| `footerText` | string | No | Optional footer label (`<=160` chars). |

---

## 2. Allowlisted Enums

### Table Columns (`columns[].key`)
`srNo`, `item`, `hsnSac`, `qty`, `unit`, `rate`, `discount`, `taxable`, `taxRate`, `taxAmount`, `total`

- **Required columns:** `item` and `qty` for all document types; `total` additionally required for `invoice` and `quotation`; `taxRate` and `taxAmount` required for `invoice` (automatically suppressed at render time on non-GST invoices).
- **Pre-render A4 layout check:** Combined minimum column widths plus `item` (`>= 86pt`) must fit inside `595.28 - leftMargin - rightMargin`. Configurations exceeding available width (e.g. 11 columns with `72pt` left/right margins) are rejected with `400 INVALID_TEMPLATE_CONFIG`.
- **Misleading label protection:** Financial columns reject contradictory labels (e.g. `"Discount"` on `taxAmount`, `"Tax"` on `discount`, `"Total"` on `qty`).

### Section Types (`sections[].type`)
`companyHeader`, `documentInformation`, `customerDetails`, `itemTable`, `taxSummary`, `grandTotal`, `amountInWords`, `bankDetails`, `terms`, `signature`, `footer`

- **Required & visible (`visible: true`, unconditional):**
  - **invoice:** `companyHeader`, `documentInformation`, `customerDetails`, `itemTable`, `taxSummary`, `grandTotal`
  - **quotation:** `companyHeader`, `documentInformation`, `customerDetails`, `itemTable`, `grandTotal`
  - **challan:** `companyHeader`, `documentInformation`, `customerDetails`, `itemTable`
- **No duplicate sections:** Each section `type` may appear at most once (prevents conflicting visibility rules).
- **Unconditional required sections:** Required sections must omit `condition` or set `"condition": "always"`. Conditions such as `whenHasLogo`, `whenHasSignature`, `whenHasBankDetails`, or `whenGst` are rejected on required sections.
- **Document-classification title protection:** `companyHeader.title` rejects cross-type misleading titles (e.g. `"QUOTATION"` or `"DELIVERY CHALLAN"` on an `invoice`; `"TAX INVOICE"` on a `quotation` or `challan`).

### Section Layouts (`sections[].layout`)
`logo-left`, `logo-right`, `logo-top`, `compact`, `two-column`, `stacked`

### Predefined Conditions (`sections[].condition`)
`always`, `whenGst`, `whenNonGst`, `whenHasLogo`, `whenHasSignature`, `whenHasStamp`, `whenHasShippingAddress`, `whenHasBankDetails`, `whenHasPaymentQr`, `whenHasTerms`

---

## 3. Security Rejection Rules

The validator rejects any payload containing:
- Prototype keys (`__proto__`, `constructor`, `prototype`)
- Any string containing `javascript:`, `http://`, `https://`, `file://`, `<script`, `eval(`, `new Function`, `require(`, `import(`, `process.`, or `fs.`
- Unknown fields at any object level
- Payload larger than `64 KiB` or nested deeper than `6` levels
- Non-A4 page size, landscape orientation, or unapproved font families
- Missing or hidden required sections/columns, conditional suppression of required sections, duplicate sections, or misleading titles/labels
- Unsupported Unicode scripts (Devanagari, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Gurmukhi, Arabic, CJK) inside labels/titles/`footerText` — bundled Roboto supports English/Latin and `₹` only

---

## 4. Invalid Example (Rejected — `400 INVALID_TEMPLATE_CONFIG`)

```json
{
  "schemaVersion": 1,
  "templateKey": "bad-tpl",
  "documentType": "invoice",
  "rendererKey": "declarative-layout",
  "rendererVersion": 1,
  "theme": {
    "primaryColor": "#172554",
    "fontFamily": "ComicSans",
    "customCss": "body { color: red; }"
  },
  "footerText": "https://evil.example/track.png",
  "columns": [{ "key": "item", "label": "Item", "widthWeight": 40, "align": "left" }],
  "sections": [{ "type": "grandTotal", "visible": false }]
}
```

Rejections triggered:
- Unknown field `theme.customCss`
- Unapproved font `theme.fontFamily`
- Disallowed external URL in `footerText`
- Missing required columns `qty` and `total`
- Required section `grandTotal` hidden; missing required sections (`companyHeader`, `documentInformation`, `customerDetails`, `itemTable`, `taxSummary`)
