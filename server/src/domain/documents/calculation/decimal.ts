import Decimal from 'decimal.js';

/**
 * Isolated Decimal.js constructor — never mutates the global Decimal configuration.
 * 40 significant digits easily exceeds all bounded Phase 5 inputs and repeating GST divisions.
 */
export const CalcDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -20,
  toExpPos: 40,
});

export type CalcDecimalValue = InstanceType<typeof CalcDecimal>;

/** Maximum technical monetary value in integer paise (₹99,999,999,999.99 ≈ ₹10,000 crore, safely within MAX_SAFE_INTEGER). */
export const MAX_MONEY_PAISE = 9_999_999_999_999; // 10^13 - 1 paise = ₹99,999,999,999.99 (9,999.999999999 crore)
export const MAX_UNIT_RATE_INTEGER = 999_999_999n; // Matches Phase 4 MAX_RATE_INTEGER_PART
export const MAX_QUANTITY_INTEGER = 999_999_999n;
export const MAX_DOCUMENT_LINES = 200;

export class CalculationError extends Error {
  code: string;
  field?: string;

  constructor(code: string, message: string, field?: string) {
    super(message);
    this.name = 'CalculationError';
    this.code = code;
    this.field = field;
  }
}

export interface DecimalParseOptions {
  field: string;
  maxDecimals: number;
  maxIntegerPart?: bigint;
  maxValue?: string;
  allowZero?: boolean;
}

export function parseExactDecimalString(raw: unknown, opts: DecimalParseOptions): {
  canonical: string;
  value: CalcDecimalValue;
} {
  if (typeof raw !== 'string') {
    throw new CalculationError(
      'INVALID_DECIMAL',
      `${opts.field} must be provided as an exact decimal string.`,
      opts.field
    );
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    throw new CalculationError('INVALID_DECIMAL', `${opts.field} is required.`, opts.field);
  }
  if (/[eE]/.test(trimmed)) {
    throw new CalculationError(
      'INVALID_DECIMAL',
      `Scientific notation is not allowed for ${opts.field}.`,
      opts.field
    );
  }
  if (trimmed.startsWith('-')) {
    throw new CalculationError(
      'INVALID_DECIMAL',
      `${opts.field} cannot be negative.`,
      opts.field
    );
  }
  if (trimmed.startsWith('+')) {
    throw new CalculationError(
      'INVALID_DECIMAL',
      `Leading "+" sign is not allowed for ${opts.field}.`,
      opts.field
    );
  }

  const pattern =
    opts.maxDecimals > 0
      ? new RegExp(`^\\d+(?:\\.\\d{1,${opts.maxDecimals}})?$`)
      : /^\d+$/;

  if (!pattern.test(trimmed)) {
    throw new CalculationError(
      'INVALID_DECIMAL_PRECISION',
      `${opts.field} must be a non-negative decimal with at most ${opts.maxDecimals} decimal places.`,
      opts.field
    );
  }

  const [intPartRaw, fracPart = ''] = trimmed.split('.');
  const intNormalized = intPartRaw.replace(/^0+(?=\d)/, '') || '0';

  if (opts.maxIntegerPart !== undefined && BigInt(intNormalized) > opts.maxIntegerPart) {
    throw new CalculationError(
      'AMOUNT_OVERFLOW',
      `${opts.field} exceeds the maximum supported value.`,
      opts.field
    );
  }

  const canonical = fracPart.length > 0 ? `${intNormalized}.${fracPart}` : intNormalized;
  const value = new CalcDecimal(canonical);

  if (!value.isFinite()) {
    throw new CalculationError('INVALID_DECIMAL', `${opts.field} must be finite.`, opts.field);
  }

  if (opts.allowZero === false && value.isZero()) {
    throw new CalculationError(
      'ZERO_NOT_ALLOWED',
      `${opts.field} must be greater than zero.`,
      opts.field
    );
  }

  if (opts.maxValue !== undefined && value.greaterThan(new CalcDecimal(opts.maxValue))) {
    throw new CalculationError(
      'AMOUNT_OVERFLOW',
      `${opts.field} must not exceed ${opts.maxValue}.`,
      opts.field
    );
  }

  return { canonical, value };
}

export function assertSafePaise(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MONEY_PAISE) {
    throw new CalculationError(
      'AMOUNT_OVERFLOW',
      `${field} exceeds the supported safe monetary range.`,
      field
    );
  }
  return value;
}

export function safeAddPaise(a: number, b: number, field: string): number {
  const sum = a + b;
  return assertSafePaise(sum, field);
}

export function paiseToRupeesString(paise: number): string {
  assertSafePaise(paise, 'paise');
  const rupees = Math.floor(paise / 100);
  const rem = String(paise % 100).padStart(2, '0');
  return `${rupees}.${rem}`;
}

export function normalizeRateKey(rateStr: string): string {
  const { value } = parseExactDecimalString(rateStr, {
    field: 'gstRate',
    maxDecimals: 2,
    maxValue: '100',
    allowZero: true,
  });
  return value.toString();
}
