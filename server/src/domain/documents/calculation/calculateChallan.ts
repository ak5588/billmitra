import {
  CalcDecimal,
  CalculationError,
  MAX_DOCUMENT_LINES,
  MAX_QUANTITY_INTEGER,
  MAX_UNIT_RATE_INTEGER,
  assertSafePaise,
  parseExactDecimalString,
  safeAddPaise,
} from './decimal';

export type ChallanValuationStatus = 'none' | 'partial' | 'complete';

export interface ChallanLineValuationInput {
  lineId: string;
  quantity: string;
  declaredUnitValue?: string | null;
}

export interface ChallanLineValuationResult {
  lineId: string;
  quantity: string;
  declaredUnitValue: string | null;
  declaredLineValuePaise: number | null;
}

export interface ChallanValuationSummary {
  valuationStatus: ChallanValuationStatus;
  valuedLineCount: number;
  unvaluedLineCount: number;
  totalDeclaredValuePaise: number | null;
}

export interface ChallanCalculationResult {
  calculationVersion: 'CHALLAN_VAL_V1';
  lines: ChallanLineValuationResult[];
  summary: ChallanValuationSummary;
}

/**
 * Pure, server-authoritative quantity-first valuation calculator for Delivery Challans.
 * Strictly separate from invoice/quotation GST calculations!
 *
 * - Missing declaredUnitValue (`null` / `undefined` / `''`) stays `null` (distinct from explicit `'0'`).
 * - Explicit `'0'` yields `declaredLineValuePaise: 0`.
 * - Positive values compute exact `quantity * declaredUnitValue` rounded half-up to 2 decimals (integer paise).
 * - Never calculates GST, discounts, taxable value, or revenue totals.
 */
export function calculateChallanValuation(params: {
  lines: ReadonlyArray<ChallanLineValuationInput>;
  allowZeroQuantity?: boolean;
}): ChallanCalculationResult {
  if (params.lines.length > MAX_DOCUMENT_LINES) {
    throw new CalculationError(
      'TOO_MANY_LINES',
      `A challan may contain at most ${MAX_DOCUMENT_LINES} lines.`,
      'lines'
    );
  }

  let valuedLineCount = 0;
  let unvaluedLineCount = 0;
  let sumPaise = 0;

  const lines: ChallanLineValuationResult[] = params.lines.map((line, idx) => {
    const qtyParsed = parseExactDecimalString(line.quantity, {
      field: `lines[${idx}].quantity`,
      maxDecimals: 4,
      maxIntegerPart: MAX_QUANTITY_INTEGER,
      allowZero: params.allowZeroQuantity !== false,
    });

    const rawUnit = line.declaredUnitValue;
    if (rawUnit === undefined || rawUnit === null || (typeof rawUnit === 'string' && rawUnit.trim() === '')) {
      unvaluedLineCount++;
      return {
        lineId: line.lineId,
        quantity: qtyParsed.canonical,
        declaredUnitValue: null,
        declaredLineValuePaise: null,
      };
    }

    const valParsed = parseExactDecimalString(rawUnit, {
      field: `lines[${idx}].declaredUnitValue`,
      maxDecimals: 4,
      maxIntegerPart: MAX_UNIT_RATE_INTEGER,
      allowZero: true,
    });

    const linePaiseDecimal = qtyParsed.value
      .times(valParsed.value)
      .times(100)
      .toDecimalPlaces(0, CalcDecimal.ROUND_HALF_UP);

    const linePaise = assertSafePaise(
      linePaiseDecimal.toNumber(),
      `lines[${idx}].declaredLineValuePaise`
    );

    valuedLineCount++;
    sumPaise = safeAddPaise(sumPaise, linePaise, 'totalDeclaredValuePaise');

    return {
      lineId: line.lineId,
      quantity: qtyParsed.canonical,
      declaredUnitValue: valParsed.canonical,
      declaredLineValuePaise: linePaise,
    };
  });

  const valuationStatus: ChallanValuationStatus =
    valuedLineCount === 0
      ? 'none'
      : unvaluedLineCount === 0
        ? 'complete'
        : 'partial';

  return {
    calculationVersion: 'CHALLAN_VAL_V1',
    lines,
    summary: {
      valuationStatus,
      valuedLineCount,
      unvaluedLineCount,
      totalDeclaredValuePaise: valuationStatus === 'none' ? null : sumPaise,
    },
  };
}
