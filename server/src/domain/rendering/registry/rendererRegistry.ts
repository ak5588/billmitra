import type { DocumentType } from '../../../types/document';
import type { RenderDocumentDTO } from '../dto/renderDocumentDto';
import {
  APPROVED_FONT_FAMILIES,
  CONDITION_KEYS,
  REQUIRED_SECTIONS_BY_DOC_TYPE,
  SECTION_TYPES,
  TABLE_COLUMN_KEYS,
  TEMPLATE_SCHEMA_VERSION,
  validateDeclarativeTemplateConfig,
  type DeclarativeTemplateConfig,
  type TemplateValidationIssue,
} from '../schema/templateConfigSchema';
import { buildDeclarativePdfDefinition } from '../templates/declarative/declarativeRenderer';
import { A4_WIDTH_PT } from '../shared/layoutSafety';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../templates/defaults/defaultConfigs';

export interface RendererDefinition {
  rendererKey: string;
  rendererVersion: number;
  displayName: string;
  description: string;
  sourceKind: 'declarative' | 'code_renderer';
  supportedDocumentTypes: ReadonlyArray<DocumentType>;
  supportedSchemaVersions: ReadonlyArray<number>;
  fontRequirements: ReadonlyArray<string>;
  /** Guarantees unremovable TEST DOCUMENT watermark on every page in sandbox mode. */
  supportsSandboxWatermark: boolean;
  validateConfig: (raw: unknown) => {
    valid: boolean;
    config?: DeclarativeTemplateConfig;
    issues: TemplateValidationIssue[];
  };
  createDefaultConfig: (documentType: DocumentType) => DeclarativeTemplateConfig;
  buildDocDefinition: (
    dto: RenderDocumentDTO,
    config: DeclarativeTemplateConfig
  ) => Record<string, unknown>;
}

/**
 * Static, explicitly registered developer renderers.
 * Runtime HTTP requests CANNOT register new executable code or trigger dynamic imports.
 */
const REGISTERED_RENDERERS: ReadonlyArray<RendererDefinition> = [
  {
    rendererKey: 'declarative-layout',
    rendererVersion: 1,
    displayName: 'Standard Declarative Layout',
    description:
      'Configurable A4 portrait layout supporting conditional GST/non-GST invoice, quotation, and delivery challan designs.',
    sourceKind: 'declarative',
    supportedDocumentTypes: ['invoice', 'quotation', 'challan'],
    supportedSchemaVersions: [TEMPLATE_SCHEMA_VERSION],
    fontRequirements: APPROVED_FONT_FAMILIES,
    supportsSandboxWatermark: true,
    validateConfig: validateDeclarativeTemplateConfig,
    createDefaultConfig(documentType: DocumentType) {
      if (documentType === 'quotation') return createDefaultQuotationConfig();
      if (documentType === 'challan') return createDefaultChallanConfig();
      return createDefaultInvoiceConfig();
    },
    buildDocDefinition: buildDeclarativePdfDefinition,
  },
  {
    rendererKey: 'industrial-invoice',
    rendererVersion: 1,
    displayName: 'Industrial Grid Invoice (Code Renderer)',
    description:
      'Developer-created TypeScript invoice renderer featuring compact full-grid engineering styling with high legibility for B2B manufacturing.',
    sourceKind: 'code_renderer',
    supportedDocumentTypes: ['invoice'],
    supportedSchemaVersions: [TEMPLATE_SCHEMA_VERSION],
    fontRequirements: APPROVED_FONT_FAMILIES,
    supportsSandboxWatermark: true,
    validateConfig: validateDeclarativeTemplateConfig,
    createDefaultConfig: () => createDefaultIndustrialInvoiceConfig(),
    buildDocDefinition(dto, config) {
      // Code-level renderer enhances visual presentation with crisp industrial top accent bar.
      const base = buildDeclarativePdfDefinition(dto, {
        ...config,
        theme: {
          ...config.theme,
          borderStyle: 'fullGrid',
          tableHeaderStyle: 'tinted',
        },
      });
      const content = Array.isArray(base.content) ? [...base.content] : [];
      const barWidth =
        A4_WIDTH_PT - config.page.marginsPt.left - config.page.marginsPt.right;
      content.unshift({
        canvas: [
          {
            type: 'rect',
            x: 0,
            y: 0,
            w: barWidth,
            h: 4,
            color: config.theme.primaryColor,
          },
        ],
        margin: [0, 0, 0, 8],
      });
      return { ...base, content };
    },
  },
];

export function listRegisteredRenderers() {
  return REGISTERED_RENDERERS.map((r) => ({
    rendererKey: r.rendererKey,
    rendererVersion: r.rendererVersion,
    displayName: r.displayName,
    description: r.description,
    sourceKind: r.sourceKind,
    supportedDocumentTypes: [...r.supportedDocumentTypes],
    supportedSchemaVersions: [...r.supportedSchemaVersions],
    fontRequirements: [...r.fontRequirements],
  }));
}

export function findRenderer(
  rendererKey: string,
  rendererVersion: number
): RendererDefinition | undefined {
  return REGISTERED_RENDERERS.find(
    (r) => r.rendererKey === rendererKey && r.rendererVersion === rendererVersion
  );
}

export function getRendererSchemaMetadata(rendererKey: string, rendererVersion: number) {
  const renderer = findRenderer(rendererKey, rendererVersion);
  if (!renderer) return null;
  return {
    rendererKey: renderer.rendererKey,
    rendererVersion: renderer.rendererVersion,
    displayName: renderer.displayName,
    sourceKind: renderer.sourceKind,
    supportedDocumentTypes: [...renderer.supportedDocumentTypes],
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    approvedFonts: [...APPROVED_FONT_FAMILIES],
    sectionTypes: [...SECTION_TYPES],
    requiredSectionsByDocumentType: {
      invoice: Array.from(REQUIRED_SECTIONS_BY_DOC_TYPE.invoice),
      quotation: Array.from(REQUIRED_SECTIONS_BY_DOC_TYPE.quotation),
      challan: Array.from(REQUIRED_SECTIONS_BY_DOC_TYPE.challan),
    },
    tableColumns: [...TABLE_COLUMN_KEYS],
    conditions: [...CONDITION_KEYS],
    pageConstraints: {
      size: 'A4',
      orientation: 'portrait',
      marginsPt: { min: 18, max: 80 },
    },
    defaultConfig: renderer.createDefaultConfig(renderer.supportedDocumentTypes[0]),
  };
}
