# BillMitra V2 — Custom Code-Level Renderer Development Guide

Developer guide for adding a new TypeScript PDF renderer (`sourceKind: 'code_renderer'`) directly inside the BillMitra codebase. Unlike declarative JSON templates (which require no deployment), custom code renderers go through normal Git review, automated testing, build, and deployment.

---

## 1. When to Create a Code Renderer

Use **Declarative JSON** (`TEMPLATE_IMPORT_GUIDE.md`) whenever colors, margins, font sizes, column order/labels, header variants, or section visibility are enough.

Create a **TypeScript Code Renderer** when a client needs structural visual design beyond the declarative schema (e.g., custom `canvas` vector accents, specialized industrial engineering grids, or bespoke multi-band headers).

---

## 2. Rules Every Code Renderer Must Follow

1. **Presentation-only:** Accept `RenderDocumentDTO` — **never** recalculate GST, discounts, rounding, or grand totals. Use `formatIndianRupeesFromPaise`, `formatPaisePlain`, and `safeRateCell` / string rates.
2. **Respect required sections & preview banners:** Always display `dto.previewBannerText` when `dto.isSyntheticPreview === true`, company/document identity, line items, and totals (for invoice/quotation).
3. **Zero I/O or external URLs:** Never call `fetch`, `fs.readFile`, or pass `http(s)://` / `file://` image references. Branding arrives strictly as safe in-memory data URLs inside `dto.branding`.
4. **Approved bundled fonts only:** Use `config.theme.fontFamily` (currently `'Roboto'`, covering Latin + `₹`; Indic/RTL/CJK scripts are explicitly rejected via `layoutSafety.ts`).
5. **A4 portrait & dynamic margin safety:** Never hardcode `539pt` widths — compute printable width as `A4_WIDTH_PT - marginsPt.left - marginsPt.right`. Use `headerRows: 1`, `dontBreakRows: true`, `unbreakable: true` on summary/signature blocks, `header()` for continuation-page synthetic banners, and clean `footer(currentPage, pageCount)`.
6. **Never modify `realIssuanceEnabled` or tenant isolation.**

---

## 3. Step-by-Step Procedure

### Step 1: Implement the renderer builder
Create a module under `server/src/domain/rendering/templates/custom/<yourRenderer>.ts`:

```ts
import type { RenderDocumentDTO } from '../../dto/renderDocumentDto';
import type { DeclarativeTemplateConfig } from '../../schema/templateConfigSchema';
import { buildDeclarativePdfDefinition } from '../declarative/declarativeRenderer';

export function buildMyCustomPdfDefinition(
  dto: RenderDocumentDTO,
  config: DeclarativeTemplateConfig
): Record<string, unknown> {
  const base = buildDeclarativePdfDefinition(dto, config);
  const content = Array.isArray(base.content) ? [...base.content] : [];
  // Add custom pdfmake vector elements, layout bands, etc.
  return { ...base, content };
}
```

*(Reference example in repo: `industrial-invoice@v1` inside `server/src/domain/rendering/registry/rendererRegistry.ts`.)*

### Step 2: Register statically in `rendererRegistry.ts`
Add an entry to `REGISTERED_RENDERERS`:

```ts
{
  rendererKey: 'my-custom-invoice',
  rendererVersion: 1,
  displayName: 'My Custom Invoice',
  description: 'Short description shown in Super Admin portal.',
  sourceKind: 'code_renderer',
  supportedDocumentTypes: ['invoice'],
  supportedSchemaVersions: [TEMPLATE_SCHEMA_VERSION],
  fontRequirements: APPROVED_FONT_FAMILIES,
  validateConfig: validateDeclarativeTemplateConfig,
  createDefaultConfig: () => ({
    ...createDefaultInvoiceConfig(),
    templateKey: 'invoice-my-custom',
    rendererKey: 'my-custom-invoice',
    rendererVersion: 1,
  }),
  buildDocDefinition: buildMyCustomPdfDefinition,
}
```

### Step 3: Versioning rule
If you make a breaking visual change after any published version uses `my-custom-invoice@v1`, **do not overwrite v1**. Add `rendererVersion: 2` alongside v1 so historical documents continue rendering identically.

### Step 4: Test & visually inspect
1. Add assertions in `server/src/tests/phase6.test.ts` (or a dedicated test file) covering:
   - Schema validation & `supportedDocumentTypes` enforcement
   - Synthetic fixtures (`gst_exclusive`, `non_gst`, `inter_state`, `multi_rate`, `multi_page`, `long_description`)
   - Zero disk persistence (`server/uploads/` unchanged)
2. Render sample PDFs and visually inspect every page as images (check `₹` glyph, wrapping, repeating table headers, no overlaps, preview banner).
3. Run `npm run typecheck`, `npm run build`, and `npm --prefix server test`.

### Step 5: Publish & assign via Super Admin portal
After deployment, the new renderer appears automatically under **Admin → Templates → New Template** (`GET /api/v2/admin/template-renderers`). Create a draft, preview, publish, and assign to the target business.
