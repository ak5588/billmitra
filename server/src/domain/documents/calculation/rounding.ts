import { CalcDecimal, type CalcDecimalValue, assertSafePaise } from './decimal';

const HUNDRED = new CalcDecimal(100);

/**
 * Quantizes an exact rupee decimal value to integer paise using ROUND_HALF_UP.
 * Example: 314.375 -> 31438 paise (₹314.38).
 */
export function roundRupeesToPaise(rupees: CalcDecimalValue, field: string): number {
  if (!rupees.isFinite()) {
    throw new Error(`Non-finite decimal encountered for ${field}.`);
  }
  const paiseDecimal = rupees.times(HUNDRED).toDecimalPlaces(0, CalcDecimal.ROUND_HALF_UP);
  if (paiseDecimal.isNegative()) {
    throw new Error(`Negative monetary amount encountered for ${field}.`);
  }
  const asNum = paiseDecimal.toNumber();
  return assertSafePaise(asNum, field);
}

/**
 * Internal deterministic odd-paise allocation policy (INR_LINE_V1):
 * Assigns any residual paisa to the first applicable tax component (CGST),
 * guaranteeing centralPaise + localPaise === totalTaxPaise exactly.
 */
export function splitIntraStateTaxPaise(totalTaxPaise: number): {
  centralPaise: number;
  localPaise: number;
} {
  assertSafePaise(totalTaxPaise, 'totalTaxPaise');
  const centralPaise = Math.ceil(totalTaxPaise / 2);
  const localPaise = totalTaxPaise - centralPaise;
  return { centralPaise, localPaise };
}
