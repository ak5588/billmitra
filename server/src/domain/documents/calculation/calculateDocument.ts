import {
  CalcDecimal,
  CalculationError,
  MAX_DOCUMENT_LINES,
  MAX_QUANTITY_INTEGER,
  MAX_UNIT_RATE_INTEGER,
  normalizeRateKey,
  parseExactDecimalString,
  safeAddPaise,
} from './decimal';
import { roundRupeesToPaise } from './rounding';
import { calculateLineDiscount, type DiscountInput, type DiscountType } from './discounts';
import {
  calculateLineTax,
  type TaxCalculationMode,
  type TaxClassification,
} from './taxes';
import { resolveDomesticSupplyKind, type SupplyKind } from '../validation/indiaStates';

export const CALCULATION_VERSION = 'INR_LINE_V1' as const;

export type DocumentTaxMode = 'gst' | 'non_gst';

export interface CalculationLineInput {
  lineId: string;
  quantity: string;
  unitRate: string;
  discount?: DiscountInput;
  taxClassification: TaxClassification;
  priceIncludesGst?: boolean;
  gstRate?: string | null;
}

export interface CalculateDocumentInput {
  taxMode: DocumentTaxMode;
  supplierStateCode?: string;
  placeOfSupplyCode?: string;
  permittedGstRates?: string[];
  allowZeroQuantity?: boolean; // Drafts may save incomplete lines; issuance passes false.
  lines: CalculationLineInput[];
}

export interface CalculatedLineResult {
  lineId: string;
  quantity: string;
  unitRate: string;
  enteredPriceBasis: TaxCalculationMode;
  grossAmountPaise: number;
  discountType: DiscountType;
  discountValue: string | null;
  discountAmountPaise: number;
  netEnteredPaise: number;
  taxClassification: TaxClassification;
  gstRate: string | null;
  taxableAmountPaise: number;
  nonTaxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
}

export interface DocumentTotalsResult {
  grossAmountPaise: number;
  discountAmountPaise: number;
  taxableAmountPaise: number;
  nonTaxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  roundingAdjustmentPaise: number;
  grandTotalPaise: number;
  hasMixedPriceBasis: boolean;
}

export interface CalculateDocumentResult {
  calculationVersion: typeof CALCULATION_VERSION;
  taxMode: DocumentTaxMode;
  supplyKind: SupplyKind | null;
  lines: CalculatedLineResult[];
  totals: DocumentTotalsResult;
}

/**
 * Pure, deterministic, server-authoritative document calculator (INR_LINE_V1).
 * Independent of Express, MongoDB, system clock, and global Decimal state.
 */
export function calculateDocument(input: CalculateDocumentInput): CalculateDocumentResult {
  if (!Array.isArray(input.lines)) {
    throw new CalculationError('INVALID_LINES', 'Document lines must be an array.', 'lines');
  }
  if (input.lines.length > MAX_DOCUMENT_LINES) {
    throw new CalculationError(
      'TOO_MANY_LINES',
      `A document may contain at most ${MAX_DOCUMENT_LINES} lines.`,
      'lines'
    );
  }

  let supplyKind: SupplyKind | null = null;
  if (input.taxMode === 'gst') {
    if (!input.supplierStateCode || !input.placeOfSupplyCode) {
      throw new CalculationError(
        'MISSING_SUPPLY_CONTEXT',
        'Supplier state code and place of supply state code are required for GST documents.',
        'taxContext.placeOfSupplyCode'
      );
    }
    try {
      supplyKind = resolveDomesticSupplyKind(input.supplierStateCode, input.placeOfSupplyCode);
    } catch (err) {
      throw new CalculationError(
        'INVALID_SUPPLY_CONTEXT',
        err instanceof Error ? err.message : 'Invalid domestic supply context.',
        'taxContext.placeOfSupplyCode'
      );
    }
  } else if (input.taxMode !== 'non_gst') {
    throw new CalculationError(
      'INVALID_TAX_MODE',
      `Unsupported document tax mode "${String(input.taxMode)}".`,
      'taxMode'
    );
  }

  const permittedRateSet =
    input.permittedGstRates && input.permittedGstRates.length > 0
      ? new Set(input.permittedGstRates.map((r) => normalizeRateKey(r)))
      : undefined;

  let grossAmountPaise = 0;
  let discountAmountPaise = 0;
  let taxableAmountPaise = 0;
  let nonTaxableAmountPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let utgstPaise = 0;
  let igstPaise = 0;
  let totalTaxPaise = 0;
  let grandTotalPaise = 0;

  let sawExclusive = false;
  let sawInclusive = false;
  const calculatedLines: CalculatedLineResult[] = [];

  for (let i = 0; i < input.lines.length; i++) {
    const line = input.lines[i];
    const linePrefix = `lines[${i}]`;

    const qty = parseExactDecimalString(line.quantity, {
      field: `${linePrefix}.quantity`,
      maxDecimals: 4,
      maxIntegerPart: MAX_QUANTITY_INTEGER,
      allowZero: input.allowZeroQuantity === true,
    });
    const rate = parseExactDecimalString(line.unitRate, {
      field: `${linePrefix}.unitRate`,
      maxDecimals: 4,
      maxIntegerPart: MAX_UNIT_RATE_INTEGER,
      allowZero: true,
    });

    const extendedRupees = new CalcDecimal(qty.value).times(rate.value);
    const lineGrossPaise = roundRupeesToPaise(extendedRupees, `${linePrefix}.grossAmountPaise`);

    const discount = calculateLineDiscount(lineGrossPaise, line.discount, linePrefix);

    let lineCalcMode: TaxCalculationMode;
    if (input.taxMode === 'non_gst') {
      if (line.taxClassification !== 'non_gst') {
        throw new CalculationError(
          'TAX_MODE_MISMATCH',
          'Non-GST documents cannot contain GST-taxable or special-classification lines.',
          `${linePrefix}.taxClassification`
        );
      }
      lineCalcMode = 'non_gst';
    } else {
      lineCalcMode = line.priceIncludesGst ? 'gst_inclusive' : 'gst_exclusive';
      if (lineCalcMode === 'gst_inclusive') sawInclusive = true;
      else sawExclusive = true;
    }

    const tax = calculateLineTax({
      netEnteredPaise: discount.netEnteredPaise,
      mode: lineCalcMode,
      classification: line.taxClassification,
      gstRate: input.taxMode === 'non_gst' ? null : line.gstRate,
      supplyKind: supplyKind ?? undefined,
      permittedGstRates: permittedRateSet,
      linePrefix,
    });

    grossAmountPaise = safeAddPaise(grossAmountPaise, lineGrossPaise, 'totals.grossAmountPaise');
    discountAmountPaise = safeAddPaise(
      discountAmountPaise,
      discount.discountAmountPaise,
      'totals.discountAmountPaise'
    );
    taxableAmountPaise = safeAddPaise(
      taxableAmountPaise,
      tax.taxableAmountPaise,
      'totals.taxableAmountPaise'
    );
    nonTaxableAmountPaise = safeAddPaise(
      nonTaxableAmountPaise,
      tax.nonTaxableAmountPaise,
      'totals.nonTaxableAmountPaise'
    );
    cgstPaise = safeAddPaise(cgstPaise, tax.cgstPaise, 'totals.cgstPaise');
    sgstPaise = safeAddPaise(sgstPaise, tax.sgstPaise, 'totals.sgstPaise');
    utgstPaise = safeAddPaise(utgstPaise, tax.utgstPaise, 'totals.utgstPaise');
    igstPaise = safeAddPaise(igstPaise, tax.igstPaise, 'totals.igstPaise');
    totalTaxPaise = safeAddPaise(totalTaxPaise, tax.totalTaxPaise, 'totals.totalTaxPaise');
    grandTotalPaise = safeAddPaise(grandTotalPaise, tax.lineTotalPaise, 'totals.grandTotalPaise');

    calculatedLines.push({
      lineId: line.lineId,
      quantity: qty.canonical,
      unitRate: rate.canonical,
      enteredPriceBasis: tax.taxCalculationMode,
      grossAmountPaise: lineGrossPaise,
      discountType: discount.type,
      discountValue: discount.value,
      discountAmountPaise: discount.discountAmountPaise,
      netEnteredPaise: discount.netEnteredPaise,
      taxClassification: tax.taxClassification,
      gstRate: tax.gstRate,
      taxableAmountPaise: tax.taxableAmountPaise,
      nonTaxableAmountPaise: tax.nonTaxableAmountPaise,
      cgstPaise: tax.cgstPaise,
      sgstPaise: tax.sgstPaise,
      utgstPaise: tax.utgstPaise,
      igstPaise: tax.igstPaise,
      totalTaxPaise: tax.totalTaxPaise,
      lineTotalPaise: tax.lineTotalPaise,
    });
  }

  // Reconcile final invariants explicitly.
  const roundingAdjustmentPaise = 0;
  if (
    cgstPaise + sgstPaise + utgstPaise + igstPaise !== totalTaxPaise ||
    taxableAmountPaise + nonTaxableAmountPaise + totalTaxPaise + roundingAdjustmentPaise !==
      grandTotalPaise
  ) {
    throw new CalculationError(
      'RECONCILIATION_FAILURE',
      'Document monetary totals failed internal reconciliation.'
    );
  }

  return {
    calculationVersion: CALCULATION_VERSION,
    taxMode: input.taxMode,
    supplyKind,
    lines: calculatedLines,
    totals: {
      grossAmountPaise,
      discountAmountPaise,
      taxableAmountPaise,
      nonTaxableAmountPaise,
      cgstPaise,
      sgstPaise,
      utgstPaise,
      igstPaise,
      totalTaxPaise,
      roundingAdjustmentPaise,
      grandTotalPaise,
      hasMixedPriceBasis: sawExclusive && sawInclusive,
    },
  };
}
