import type { TableColumnKey, TemplateTableColumnConfig } from '../schema/templateConfigSchema';

export const A4_WIDTH_PT = 595.28;
export const MIN_ITEM_COL_WIDTH_PT = 86;

export const MIN_COL_WIDTH_PT: Record<Exclude<TableColumnKey, 'item'>, number> = {
  srNo: 20,
  hsnSac: 42,
  qty: 36,
  unit: 28,
  rate: 50,
  discount: 44,
  taxable: 48,
  taxRate: 34,
  taxAmount: 46,
  total: 60,
};

export function computeTableColumnWidths(
  columns: ReadonlyArray<TemplateTableColumnConfig>,
  printableWidthPt: number
): {
  fits: boolean;
  widths: Array<'*' | number>;
  fixedSumPt: number;
  itemWidthPt: number;
  minRequiredPt: number;
} {
  const hasItem = columns.some((c) => c.key === 'item');
  let fixedSumPt = 0;

  const widths: Array<'*' | number> = columns.map((c) => {
    if (c.key === 'item') return '*';
    const minW = MIN_COL_WIDTH_PT[c.key] ?? 24;
    const w = Math.max(minW, Math.round(c.widthWeight * 2.75 * 10) / 10);
    fixedSumPt += w;
    return w;
  });

  const itemWidthPt = printableWidthPt - fixedSumPt;
  const minRequiredPt =
    columns.reduce((sum, c) => sum + (c.key === 'item' ? MIN_ITEM_COL_WIDTH_PT : MIN_COL_WIDTH_PT[c.key]), 0);

  // If proportional weights exceeded the margin budget, try compact minimums cleanly before rejecting.
  if (hasItem && itemWidthPt < MIN_ITEM_COL_WIDTH_PT && printableWidthPt >= minRequiredPt) {
    let minFixedSum = 0;
    const compactWidths: Array<'*' | number> = columns.map((c) => {
      if (c.key === 'item') return '*';
      const minW = MIN_COL_WIDTH_PT[c.key];
      minFixedSum += minW;
      return minW;
    });
    return {
      fits: true,
      widths: compactWidths,
      fixedSumPt: minFixedSum,
      itemWidthPt: printableWidthPt - minFixedSum,
      minRequiredPt,
    };
  }

  return {
    fits: hasItem ? itemWidthPt >= MIN_ITEM_COL_WIDTH_PT : fixedSumPt <= printableWidthPt,
    widths,
    fixedSumPt,
    itemWidthPt,
    minRequiredPt,
  };
}

const UNSUPPORTED_SCRIPT_RANGES: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: 'Devanagari (Hindi/Marathi)', regex: /[\u0900-\u097F]/ },
  { name: 'Gujarati', regex: /[\u0A80-\u0AFF]/ },
  { name: 'Bengali/Assamese', regex: /[\u0980-\u09FF]/ },
  { name: 'Gurmukhi (Punjabi)', regex: /[\u0A00-\u0A7F]/ },
  { name: 'Tamil', regex: /[\u0B80-\u0BFF]/ },
  { name: 'Telugu', regex: /[\u0C00-\u0C7F]/ },
  { name: 'Kannada', regex: /[\u0C80-\u0CFF]/ },
  { name: 'Malayalam', regex: /[\u0D00-\u0D7F]/ },
  { name: 'Arabic/Urdu', regex: /[\u0600-\u06FF]/ },
  { name: 'CJK', regex: /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/ },
];

/**
 * Bundled Roboto TrueType fonts cover Latin scripts, common punctuation, and ₹ (U+20B9).
 * Reject unsupported Indic/RTL/CJK scripts explicitly instead of silently omitting glyphs!
 */
export function detectUnsupportedFontScripts(text: string): string | null {
  if (!text) return null;
  for (const script of UNSUPPORTED_SCRIPT_RANGES) {
    if (script.regex.test(text)) {
      return script.name;
    }
  }
  return null;
}
