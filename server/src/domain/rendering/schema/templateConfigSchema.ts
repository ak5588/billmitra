import crypto from 'crypto';
import type { DocumentType } from '../../../types/document';
import {
  A4_WIDTH_PT,
  computeTableColumnWidths,
  detectUnsupportedFontScripts,
} from '../shared/layoutSafety';

export const TEMPLATE_SCHEMA_VERSION = 1 as const;
export const MAX_TEMPLATE_CONFIG_BYTES = 65_536; // 64 KiB
export const MAX_SECTION_COUNT = 20;
export const MAX_NESTING_DEPTH = 6;

export const APPROVED_FONT_FAMILIES = ['Roboto'] as const;
export type ApprovedFontFamily = (typeof APPROVED_FONT_FAMILIES)[number];

export const SECTION_TYPES = [
  'companyHeader',
  'documentInformation',
  'customerDetails',
  'itemTable',
  'taxSummary',
  'grandTotal',
  'amountInWords',
  'bankDetails',
  'terms',
  'signature',
  'footer',
] as const;
export type TemplateSectionType = (typeof SECTION_TYPES)[number];

export const REQUIRED_SECTIONS_BY_DOC_TYPE: Record<DocumentType, ReadonlySet<TemplateSectionType>> = {
  invoice: new Set<TemplateSectionType>([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
    'taxSummary',
    'grandTotal',
  ]),
  quotation: new Set<TemplateSectionType>([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
    'grandTotal',
  ]),
  challan: new Set<TemplateSectionType>([
    'companyHeader',
    'documentInformation',
    'customerDetails',
    'itemTable',
  ]),
};

export const TABLE_COLUMN_KEYS = [
  'srNo',
  'item',
  'hsnSac',
  'qty',
  'unit',
  'rate',
  'discount',
  'taxable',
  'taxRate',
  'taxAmount',
  'total',
] as const;
export type TableColumnKey = (typeof TABLE_COLUMN_KEYS)[number];

export const CONDITION_KEYS = [
  'always',
  'whenGst',
  'whenNonGst',
  'whenHasLogo',
  'whenHasSignature',
  'whenHasStamp',
  'whenHasShippingAddress',
  'whenHasBankDetails',
  'whenHasPaymentQr',
  'whenHasTerms',
] as const;
export type PredefinedConditionKey = (typeof CONDITION_KEYS)[number];

export interface TemplateSectionConfig {
  type: TemplateSectionType;
  visible: boolean;
  layout?: 'logo-left' | 'logo-right' | 'logo-top' | 'compact' | 'two-column' | 'stacked';
  condition?: PredefinedConditionKey;
  title?: string;
}

export interface TemplateTableColumnConfig {
  key: TableColumnKey;
  label: string;
  widthWeight: number; // 1..60
  align: 'left' | 'center' | 'right';
}

export interface DeclarativeTemplateConfig {
  schemaVersion: 1;
  templateKey: string;
  documentType: DocumentType;
  rendererKey: string;
  rendererVersion: number;
  page: {
    size: 'A4';
    orientation: 'portrait';
    marginsPt: {
      top: number;
      right: number;
      bottom: number;
      left: number;
    };
  };
  theme: {
    primaryColor: string;
    secondaryColor: string;
    accentSoftColor: string;
    borderColor: string;
    textColor: string;
    mutedTextColor: string;
    fontFamily: ApprovedFontFamily;
    baseFontSize: number; // 7..11
    headingFontSize: number; // 12..22
    tableHeaderStyle: 'filled' | 'tinted' | 'minimal';
    borderStyle: 'lightHorizontal' | 'fullGrid' | 'minimal';
    rowPaddingPt: number; // 2..10
  };
  branding: {
    showLogo: boolean;
    logoMaxWidthPt: number; // 30..140
    showSignature: boolean;
    showStamp: boolean;
    showPaymentQr: boolean;
    qrSizePt: number; // 40..100
  };
  columns: TemplateTableColumnConfig[];
  sections: TemplateSectionConfig[];
  showPageNumbers: boolean;
  footerText: string;
}

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const TEMPLATE_KEY_REGEX = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const FORBIDDEN_SUBSTRINGS = [
  'javascript:',
  'http://',
  'https://',
  'file://',
  '<script',
  'eval(',
  'new Function',
  'require(',
  'import(',
  'process.',
  'fs.',
];

const ALLOWED_TOP_KEYS = new Set([
  'schemaVersion',
  'templateKey',
  'documentType',
  'rendererKey',
  'rendererVersion',
  'page',
  'theme',
  'branding',
  'columns',
  'sections',
  'showPageNumbers',
  'footerText',
]);

const ALLOWED_PAGE_KEYS = new Set(['size', 'orientation', 'marginsPt']);
const ALLOWED_MARGIN_KEYS = new Set(['top', 'right', 'bottom', 'left']);
const ALLOWED_THEME_KEYS = new Set([
  'primaryColor',
  'secondaryColor',
  'accentSoftColor',
  'borderColor',
  'textColor',
  'mutedTextColor',
  'fontFamily',
  'baseFontSize',
  'headingFontSize',
  'tableHeaderStyle',
  'borderStyle',
  'rowPaddingPt',
]);
const ALLOWED_BRANDING_KEYS = new Set([
  'showLogo',
  'logoMaxWidthPt',
  'showSignature',
  'showStamp',
  'showPaymentQr',
  'qrSizePt',
]);
const ALLOWED_COLUMN_KEYS = new Set(['key', 'label', 'widthWeight', 'align']);
const ALLOWED_SECTION_KEYS = new Set(['type', 'visible', 'layout', 'condition', 'title']);
const ALLOWED_LAYOUTS = new Set(['logo-left', 'logo-right', 'logo-top', 'compact', 'two-column', 'stacked']);
const ALLOWED_HEADER_STYLES = new Set(['filled', 'tinted', 'minimal']);
const ALLOWED_BORDER_STYLES = new Set(['lightHorizontal', 'fullGrid', 'minimal']);
const ALLOWED_ALIGNS = new Set(['left', 'center', 'right']);

export interface TemplateValidationIssue {
  path: string;
  message: string;
}

function scanUnsafeValues(value: unknown, currentPath: string, depth: number, issues: TemplateValidationIssue[]): void {
  if (depth > MAX_NESTING_DEPTH) {
    issues.push({ path: currentPath, message: `Nesting depth exceeds maximum (${MAX_NESTING_DEPTH}).` });
    return;
  }
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    for (const bad of FORBIDDEN_SUBSTRINGS) {
      if (lower.includes(bad.toLowerCase())) {
        issues.push({
          path: currentPath,
          message: `Disallowed unsafe expression or external reference ("${bad}").`,
        });
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanUnsafeValues(value[i], `${currentPath}[${i}]`, depth + 1, issues);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (PROTOTYPE_KEYS.has(key)) {
        issues.push({ path: `${currentPath}.${key}`, message: `Forbidden prototype key "${key}".` });
        continue;
      }
      scanUnsafeValues((value as Record<string, unknown>)[key], `${currentPath}.${key}`, depth + 1, issues);
    }
  }
}

function checkAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  prefix: string,
  issues: TemplateValidationIssue[]
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      issues.push({ path: prefix ? `${prefix}.${key}` : key, message: `Unknown field "${key}" is not allowed.` });
    }
  }
}

function checkColor(raw: unknown, path: string, fallback: string, issues: TemplateValidationIssue[]): string {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !HEX_COLOR_REGEX.test(raw.trim())) {
    issues.push({ path, message: 'Color must be a 6-digit hex code (e.g. "#172554").' });
    return fallback;
  }
  return raw.trim().toUpperCase();
}

function checkNumberRange(
  raw: unknown,
  path: string,
  min: number,
  max: number,
  fallback: number,
  issues: TemplateValidationIssue[]
): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) {
    issues.push({ path, message: `Must be a number between ${min} and ${max}.` });
    return fallback;
  }
  return raw;
}

export function validateDeclarativeTemplateConfig(
  rawInput: unknown
): { valid: boolean; config?: DeclarativeTemplateConfig; issues: TemplateValidationIssue[] } {
  const issues: TemplateValidationIssue[] = [];

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      valid: false,
      issues: [{ path: '$', message: 'Template configuration must be a JSON object.' }],
    };
  }

  let byteSize = 0;
  try {
    byteSize = Buffer.byteLength(JSON.stringify(rawInput), 'utf8');
  } catch {
    return {
      valid: false,
      issues: [{ path: '$', message: 'Template configuration is not safely serializable.' }],
    };
  }

  if (byteSize > MAX_TEMPLATE_CONFIG_BYTES) {
    return {
      valid: false,
      issues: [
        {
          path: '$',
          message: `Template configuration exceeds maximum size (${MAX_TEMPLATE_CONFIG_BYTES} bytes).`,
        },
      ],
    };
  }

  scanUnsafeValues(rawInput, '$', 0, issues);
  const raw = rawInput as Record<string, unknown>;
  checkAllowedKeys(raw, ALLOWED_TOP_KEYS, '', issues);

  if (raw.schemaVersion !== TEMPLATE_SCHEMA_VERSION) {
    issues.push({
      path: 'schemaVersion',
      message: `Unsupported schemaVersion. Expected ${TEMPLATE_SCHEMA_VERSION}.`,
    });
  }

  const templateKey = typeof raw.templateKey === 'string' ? raw.templateKey.trim() : '';
  if (!TEMPLATE_KEY_REGEX.test(templateKey)) {
    issues.push({
      path: 'templateKey',
      message: 'templateKey must be 3–64 lowercase alphanumeric characters or hyphens.',
    });
  }

  const docType = raw.documentType;
  if (docType !== 'invoice' && docType !== 'quotation' && docType !== 'challan') {
    issues.push({
      path: 'documentType',
      message: 'documentType must be "invoice", "quotation", or "challan".',
    });
  }

  const rendererKey = typeof raw.rendererKey === 'string' ? raw.rendererKey.trim() : '';
  if (!rendererKey || rendererKey.length > 64 || !/^[a-z0-9-]+$/.test(rendererKey)) {
    issues.push({
      path: 'rendererKey',
      message: 'rendererKey must be a valid lowercase renderer identifier.',
    });
  }

  const rendererVersion = raw.rendererVersion;
  if (typeof rendererVersion !== 'number' || !Number.isInteger(rendererVersion) || rendererVersion < 1) {
    issues.push({
      path: 'rendererVersion',
      message: 'rendererVersion must be a positive integer.',
    });
  }

  // Page
  const pageRaw = (raw.page && typeof raw.page === 'object' && !Array.isArray(raw.page)
    ? raw.page
    : {}) as Record<string, unknown>;
  checkAllowedKeys(pageRaw, ALLOWED_PAGE_KEYS, 'page', issues);
  if (pageRaw.size !== undefined && pageRaw.size !== 'A4') {
    issues.push({ path: 'page.size', message: 'Only "A4" page size is supported in Phase 6.' });
  }
  if (pageRaw.orientation !== undefined && pageRaw.orientation !== 'portrait') {
    issues.push({
      path: 'page.orientation',
      message: 'Only "portrait" orientation is supported in Phase 6.',
    });
  }
  const marginsRaw = (pageRaw.marginsPt && typeof pageRaw.marginsPt === 'object' && !Array.isArray(pageRaw.marginsPt)
    ? pageRaw.marginsPt
    : {}) as Record<string, unknown>;
  checkAllowedKeys(marginsRaw, ALLOWED_MARGIN_KEYS, 'page.marginsPt', issues);
  const marginsPt = {
    top: checkNumberRange(marginsRaw.top, 'page.marginsPt.top', 18, 72, 28, issues),
    right: checkNumberRange(marginsRaw.right, 'page.marginsPt.right', 18, 72, 28, issues),
    bottom: checkNumberRange(marginsRaw.bottom, 'page.marginsPt.bottom', 24, 80, 36, issues),
    left: checkNumberRange(marginsRaw.left, 'page.marginsPt.left', 18, 72, 28, issues),
  };

  // Theme
  const themeRaw = (raw.theme && typeof raw.theme === 'object' && !Array.isArray(raw.theme)
    ? raw.theme
    : {}) as Record<string, unknown>;
  checkAllowedKeys(themeRaw, ALLOWED_THEME_KEYS, 'theme', issues);
  const fontFamily =
    themeRaw.fontFamily === undefined ? 'Roboto' : themeRaw.fontFamily;
  if (typeof fontFamily !== 'string' || !APPROVED_FONT_FAMILIES.includes(fontFamily as ApprovedFontFamily)) {
    issues.push({
      path: 'theme.fontFamily',
      message: `Approved fonts: ${APPROVED_FONT_FAMILIES.join(', ')}.`,
    });
  }
  const tableHeaderStyle =
    themeRaw.tableHeaderStyle === undefined ? 'filled' : themeRaw.tableHeaderStyle;
  if (typeof tableHeaderStyle !== 'string' || !ALLOWED_HEADER_STYLES.has(tableHeaderStyle)) {
    issues.push({
      path: 'theme.tableHeaderStyle',
      message: 'Must be "filled", "tinted", or "minimal".',
    });
  }
  const borderStyle =
    themeRaw.borderStyle === undefined ? 'lightHorizontal' : themeRaw.borderStyle;
  if (typeof borderStyle !== 'string' || !ALLOWED_BORDER_STYLES.has(borderStyle)) {
    issues.push({
      path: 'theme.borderStyle',
      message: 'Must be "lightHorizontal", "fullGrid", or "minimal".',
    });
  }

  const theme: DeclarativeTemplateConfig['theme'] = {
    primaryColor: checkColor(themeRaw.primaryColor, 'theme.primaryColor', '#172554', issues),
    secondaryColor: checkColor(themeRaw.secondaryColor, 'theme.secondaryColor', '#2563EB', issues),
    accentSoftColor: checkColor(themeRaw.accentSoftColor, 'theme.accentSoftColor', '#EFF6FF', issues),
    borderColor: checkColor(themeRaw.borderColor, 'theme.borderColor', '#CBD5E1', issues),
    textColor: checkColor(themeRaw.textColor, 'theme.textColor', '#0F172A', issues),
    mutedTextColor: checkColor(themeRaw.mutedTextColor, 'theme.mutedTextColor', '#475569', issues),
    fontFamily: (fontFamily as ApprovedFontFamily) || 'Roboto',
    baseFontSize: checkNumberRange(themeRaw.baseFontSize, 'theme.baseFontSize', 7, 11, 8.5, issues),
    headingFontSize: checkNumberRange(themeRaw.headingFontSize, 'theme.headingFontSize', 12, 22, 16, issues),
    tableHeaderStyle: (tableHeaderStyle as DeclarativeTemplateConfig['theme']['tableHeaderStyle']) || 'filled',
    borderStyle: (borderStyle as DeclarativeTemplateConfig['theme']['borderStyle']) || 'lightHorizontal',
    rowPaddingPt: checkNumberRange(themeRaw.rowPaddingPt, 'theme.rowPaddingPt', 2, 10, 4, issues),
  };

  // Branding
  const brandRaw = (raw.branding && typeof raw.branding === 'object' && !Array.isArray(raw.branding)
    ? raw.branding
    : {}) as Record<string, unknown>;
  checkAllowedKeys(brandRaw, ALLOWED_BRANDING_KEYS, 'branding', issues);
  const branding: DeclarativeTemplateConfig['branding'] = {
    showLogo: brandRaw.showLogo === undefined ? true : Boolean(brandRaw.showLogo),
    logoMaxWidthPt: checkNumberRange(brandRaw.logoMaxWidthPt, 'branding.logoMaxWidthPt', 30, 140, 64, issues),
    showSignature: brandRaw.showSignature === undefined ? true : Boolean(brandRaw.showSignature),
    showStamp: brandRaw.showStamp === undefined ? true : Boolean(brandRaw.showStamp),
    showPaymentQr: brandRaw.showPaymentQr === undefined ? false : Boolean(brandRaw.showPaymentQr),
    qrSizePt: checkNumberRange(brandRaw.qrSizePt, 'branding.qrSizePt', 40, 100, 64, issues),
  };

  // Columns
  const columns: TemplateTableColumnConfig[] = [];
  if (!Array.isArray(raw.columns) || raw.columns.length === 0 || raw.columns.length > TABLE_COLUMN_KEYS.length) {
    issues.push({
      path: 'columns',
      message: `columns must be a non-empty array (max ${TABLE_COLUMN_KEYS.length} entries).`,
    });
  } else {
    const seenCols = new Set<string>();
    raw.columns.forEach((colRaw, i) => {
      const p = `columns[${i}]`;
      if (!colRaw || typeof colRaw !== 'object' || Array.isArray(colRaw)) {
        issues.push({ path: p, message: 'Column must be an object.' });
        return;
      }
      const c = colRaw as Record<string, unknown>;
      checkAllowedKeys(c, ALLOWED_COLUMN_KEYS, p, issues);
      const key = typeof c.key === 'string' ? c.key : '';
      if (!TABLE_COLUMN_KEYS.includes(key as TableColumnKey)) {
        issues.push({ path: `${p}.key`, message: `Unknown column key "${key}".` });
        return;
      }
      if (seenCols.has(key)) {
        issues.push({ path: `${p}.key`, message: `Duplicate column key "${key}".` });
        return;
      }
      seenCols.add(key);
      const label = typeof c.label === 'string' ? c.label.trim() : '';
      if (!label || label.length > 32) {
        issues.push({ path: `${p}.label`, message: 'Column label must be 1–32 characters.' });
      }
      const widthWeight = checkNumberRange(c.widthWeight, `${p}.widthWeight`, 1, 60, 10, issues);
      const align = typeof c.align === 'string' && ALLOWED_ALIGNS.has(c.align) ? c.align : 'left';
      if (c.align !== undefined && !ALLOWED_ALIGNS.has(String(c.align))) {
        issues.push({ path: `${p}.align`, message: 'align must be "left", "center", or "right".' });
      }
      columns.push({
        key: key as TableColumnKey,
        label,
        widthWeight,
        align: align as 'left' | 'center' | 'right',
      });
    });

    if (docType === 'invoice') {
      if (!seenCols.has('taxRate') || !seenCols.has('taxAmount')) {
        issues.push({
          path: 'columns',
          message:
            'Invoice templates must include "taxRate" and "taxAmount" columns (automatically hidden on non-GST invoices).',
        });
      }
    }

    if (!seenCols.has('item')) {
      issues.push({ path: 'columns', message: 'Required column "item" cannot be removed.' });
    }
    if (docType !== 'challan' && !seenCols.has('total')) {
      issues.push({ path: 'columns', message: 'Required column "total" cannot be removed.' });
    }
    if (!seenCols.has('qty')) {
      issues.push({ path: 'columns', message: 'Required column "qty" cannot be removed.' });
    }

    // Reject misleading financial column labels & unsupported scripts.
    const FORBIDDEN_COL_LABEL_PATTERNS: Partial<Record<TableColumnKey, RegExp>> = {
      total: /\b(discount|disc|tax only|gst only)\b/i,
      taxAmount: /\b(discount|disc|subtotal|grand\s*total)\b/i,
      taxRate: /\b(discount|disc|total|amount)\b/i,
      discount: /\b(tax|gst|cgst|sgst|igst|total)\b/i,
      qty: /\b(rate|price|amount|total|tax)\b/i,
      rate: /\b(discount|tax|gst|qty|quantity)\b/i,
    };
    columns.forEach((col, i) => {
      const badLabel = FORBIDDEN_COL_LABEL_PATTERNS[col.key];
      if (badLabel && badLabel.test(col.label)) {
        issues.push({
          path: `columns[${i}].label`,
          message: `Column label "${col.label}" misrepresents financial column "${col.key}".`,
        });
      }
      const badScript = detectUnsupportedFontScripts(col.label);
      if (badScript) {
        issues.push({
          path: `columns[${i}].label`,
          message: `Unsupported script (${badScript}) for bundled Roboto font. Use English/Latin labels in Phase 6.`,
        });
      }
    });

    // Pre-render A4 horizontal fit validation (prevents clipping/overflow past margins).
    const printableWidthPt = A4_WIDTH_PT - marginsPt.left - marginsPt.right;
    const layoutCheck = computeTableColumnWidths(columns, printableWidthPt);
    if (!layoutCheck.fits) {
      issues.push({
        path: 'columns',
        message: `Selected columns (${Math.ceil(layoutCheck.minRequiredPt)}pt min) exceed available A4 printable width (${Math.floor(printableWidthPt)}pt) with left/right margins ${marginsPt.left}/${marginsPt.right}pt. Reduce margins or remove optional columns.`,
      });
    }
  }

  // Sections
  const sections: TemplateSectionConfig[] = [];
  if (!Array.isArray(raw.sections) || raw.sections.length === 0 || raw.sections.length > MAX_SECTION_COUNT) {
    issues.push({
      path: 'sections',
      message: `sections must be an array with 1–${MAX_SECTION_COUNT} entries.`,
    });
  } else {
    const seenSections = new Map<TemplateSectionType, { visible: boolean; condition?: PredefinedConditionKey }>();
    raw.sections.forEach((secRaw, i) => {
      const p = `sections[${i}]`;
      if (!secRaw || typeof secRaw !== 'object' || Array.isArray(secRaw)) {
        issues.push({ path: p, message: 'Section must be an object.' });
        return;
      }
      const s = secRaw as Record<string, unknown>;
      checkAllowedKeys(s, ALLOWED_SECTION_KEYS, p, issues);
      const type = typeof s.type === 'string' ? s.type : '';
      if (!SECTION_TYPES.includes(type as TemplateSectionType)) {
        issues.push({ path: `${p}.type`, message: `Unknown section type "${type}".` });
        return;
      }
      const secType = type as TemplateSectionType;
      if (seenSections.has(secType)) {
        issues.push({
          path: `${p}.type`,
          message: `Duplicate section "${secType}" is not allowed (prevents conflicting visibility rules).`,
        });
        return;
      }
      const visible = s.visible === undefined ? true : s.visible;
      if (typeof visible !== 'boolean') {
        issues.push({ path: `${p}.visible`, message: 'visible must be a boolean.' });
      }
      const layout = s.layout;
      if (layout !== undefined && (typeof layout !== 'string' || !ALLOWED_LAYOUTS.has(layout))) {
        issues.push({ path: `${p}.layout`, message: 'Unsupported section layout variant.' });
      }
      const condition = s.condition;
      if (
        condition !== undefined &&
        (typeof condition !== 'string' || !CONDITION_KEYS.includes(condition as PredefinedConditionKey))
      ) {
        issues.push({ path: `${p}.condition`, message: `Unknown condition "${String(condition)}".` });
      }
      const title =
        s.title === undefined
          ? undefined
          : typeof s.title === 'string'
            ? s.title.trim()
            : '';
      if (title !== undefined && title.length > 60) {
        issues.push({ path: `${p}.title`, message: 'Section title must not exceed 60 characters.' });
      }
      if (title) {
        const badScript = detectUnsupportedFontScripts(title);
        if (badScript) {
          issues.push({
            path: `${p}.title`,
            message: `Unsupported script (${badScript}) for bundled Roboto font. Use English/Latin titles in Phase 6.`,
          });
        }
        // Prevent misleading document-classification header titles.
        if (secType === 'companyHeader') {
          const forbiddenHeaderTitles: Record<DocumentType, RegExp> = {
            invoice: /\b(quotation|estimate|proforma|delivery\s*challan|challan|bill\s*of\s*supply|credit\s*note|debit\s*note|receipt)\b/i,
            quotation: /\b(tax\s*invoice|commercial\s*invoice|delivery\s*challan|challan|bill\s*of\s*supply|credit\s*note|debit\s*note)\b/i,
            challan: /\b(tax\s*invoice|commercial\s*invoice|quotation|estimate|bill\s*of\s*supply|credit\s*note|debit\s*note)\b/i,
          };
          if (
            (docType === 'invoice' || docType === 'quotation' || docType === 'challan') &&
            forbiddenHeaderTitles[docType].test(title)
          ) {
            issues.push({
              path: `${p}.title`,
              message: `Header title "${title}" misrepresents documentType "${docType}".`,
            });
          }
        }
      }

      seenSections.set(secType, {
        visible: Boolean(visible),
        condition: condition as PredefinedConditionKey | undefined,
      });
      sections.push({
        type: secType,
        visible: Boolean(visible),
        ...(layout ? { layout: layout as TemplateSectionConfig['layout'] } : {}),
        ...(condition ? { condition: condition as PredefinedConditionKey } : {}),
        ...(title ? { title } : {}),
      });
    });

    if (docType === 'invoice' || docType === 'quotation' || docType === 'challan') {
      const required = REQUIRED_SECTIONS_BY_DOC_TYPE[docType];
      for (const reqSec of required) {
        const entry = seenSections.get(reqSec);
        if (!entry || entry.visible !== true) {
          issues.push({
            path: 'sections',
            message: `Required section "${reqSec}" must be present and visible for ${docType} templates.`,
          });
        } else if (entry.condition && entry.condition !== 'always') {
          issues.push({
            path: 'sections',
            message: `Required section "${reqSec}" cannot be hidden behind condition "${entry.condition}". Use "always" or omit condition.`,
          });
        }
      }
    }
  }

  const footerText = raw.footerText === undefined ? '' : typeof raw.footerText === 'string' ? raw.footerText.trim() : '';
  if (raw.footerText !== undefined && typeof raw.footerText !== 'string') {
    issues.push({ path: 'footerText', message: 'footerText must be a string.' });
  }
  if (footerText.length > 160) {
    issues.push({ path: 'footerText', message: 'footerText must not exceed 160 characters.' });
  }
  if (footerText) {
    const badFooterScript = detectUnsupportedFontScripts(footerText);
    if (badFooterScript) {
      issues.push({
        path: 'footerText',
        message: `Unsupported script (${badFooterScript}) for bundled Roboto font. Use English/Latin text in Phase 6.`,
      });
    }
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }

  const normalized: DeclarativeTemplateConfig = {
    schemaVersion: 1,
    templateKey,
    documentType: docType as DocumentType,
    rendererKey,
    rendererVersion: rendererVersion as number,
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsPt,
    },
    theme,
    branding,
    columns,
    sections,
    showPageNumbers: raw.showPageNumbers === undefined ? true : Boolean(raw.showPageNumbers),
    footerText,
  };

  return { valid: true, config: normalized, issues: [] };
}

export function computeTemplateConfigHash(config: DeclarativeTemplateConfig): string {
  const canonical = JSON.stringify({
    schemaVersion: config.schemaVersion,
    rendererKey: config.rendererKey,
    rendererVersion: config.rendererVersion,
    documentType: config.documentType,
    config,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
