import type { DocumentType } from '../../admin/types';
import type { MasterPagination } from '../../customers/types';

export type TemplateStatus = 'draft' | 'published' | 'retired';
export type TemplateSourceKind = 'declarative' | 'code_renderer';

export interface TemplateSectionConfig {
  type: string;
  visible: boolean;
  layout?: string;
  condition?: string;
  title?: string;
}

export interface TemplateColumnConfig {
  key: string;
  label: string;
  widthWeight: number;
  align: 'left' | 'center' | 'right';
}

export interface DeclarativeTemplateConfig {
  schemaVersion: number;
  templateKey: string;
  documentType: DocumentType;
  rendererKey: string;
  rendererVersion: number;
  page: {
    size: 'A4';
    orientation: 'portrait';
    marginsPt: { top: number; right: number; bottom: number; left: number };
  };
  theme: {
    primaryColor: string;
    secondaryColor: string;
    accentSoftColor: string;
    borderColor: string;
    textColor: string;
    mutedTextColor: string;
    fontFamily: string;
    baseFontSize: number;
    headingFontSize: number;
    tableHeaderStyle: 'filled' | 'tinted' | 'minimal';
    borderStyle: 'lightHorizontal' | 'fullGrid' | 'minimal';
    rowPaddingPt: number;
  };
  branding: {
    showLogo: boolean;
    logoMaxWidthPt: number;
    showSignature: boolean;
    showStamp: boolean;
    showPaymentQr: boolean;
    qrSizePt: number;
  };
  columns: TemplateColumnConfig[];
  sections: TemplateSectionConfig[];
  showPageNumbers: boolean;
  footerText: string;
}

export interface TemplateDTO {
  id: string;
  templateKey: string;
  versionNumber: number;
  name: string;
  documentType: DocumentType;
  sourceKind: TemplateSourceKind;
  rendererKey: string;
  rendererVersion: number;
  schemaVersion: number;
  config: DeclarativeTemplateConfig;
  configHash: string;
  status: TemplateStatus;
  revision: number;
  publishedAt: string | null;
  retiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RendererMetadataDTO {
  rendererKey: string;
  rendererVersion: number;
  displayName: string;
  description: string;
  sourceKind: TemplateSourceKind;
  supportedDocumentTypes: DocumentType[];
  supportedSchemaVersions: number[];
  fontRequirements: string[];
}

export interface RendererSchemaDTO {
  rendererKey: string;
  rendererVersion: number;
  displayName: string;
  sourceKind: TemplateSourceKind;
  supportedDocumentTypes: DocumentType[];
  schemaVersion: number;
  approvedFonts: string[];
  sectionTypes: string[];
  requiredSectionsByDocumentType: Record<DocumentType, string[]>;
  tableColumns: string[];
  conditions: string[];
  defaultConfig: DeclarativeTemplateConfig;
}

export interface TemplateValidationIssue {
  path: string;
  message: string;
}

export interface TemplateListResponse {
  items: TemplateDTO[];
  pagination: MasterPagination;
}

export const FIXTURE_OPTIONS_BY_TYPE: Record<
  DocumentType,
  Array<{ key: string; label: string }>
> = {
  invoice: [
    { key: 'gst_exclusive', label: 'GST Exclusive (Intra-State)' },
    { key: 'gst_inclusive', label: 'GST Inclusive (Intra-State)' },
    { key: 'non_gst', label: 'Non-GST Commercial Invoice' },
    { key: 'inter_state', label: 'Inter-State IGST Invoice' },
    { key: 'multi_rate', label: 'Multiple Tax Rates' },
    { key: 'multi_page', label: 'Multi-Page (42 Lines)' },
    { key: 'long_description', label: 'Long Description Wrapping' },
  ],
  quotation: [{ key: 'quotation', label: 'Quotation Sample' }],
  challan: [{ key: 'challan', label: 'Delivery Challan Sample' }],
};
