import {
  CalcDecimal,
  CalculationError,
  parseExactDecimalString,
  assertSafePaise,
} from './decimal';
import { roundRupeesToPaise } from './rounding';

export type DiscountType = 'none' | 'percentage' | 'fixed';

export interface DiscountInput {
  type: DiscountType;
  value?: string | null;
}

export interface CalculatedDiscount {
  type: DiscountType;
  value: string | null;
  discountAmountPaise: number;
  netEnteredPaise: number;
}

const HUNDRED = new CalcDecimal(100);

export function calculateLineDiscount(
  grossPaise: number,
  discount: DiscountInput | undefined,
  linePrefix: string
): CalculatedDiscount {
  assertSafePaise(grossPaise, `${linePrefix}.grossAmountPaise`);

  const type: DiscountType = discount?.type ?? 'none';
  if (type === 'none') {
    return {
      type: 'none',
      value: null,
      discountAmountPaise: 0,
      netEnteredPaise: grossPaise,
    };
  }

  if (type === 'percentage') {
    const parsed = parseExactDecimalString(discount?.value, {
      field: `${linePrefix}.discount.value`,
      maxDecimals: 4,
      maxValue: '100',
      allowZero: true,
    });
    const grossRupees = new CalcDecimal(grossPaise).div(HUNDRED);
    const discountRupees = grossRupees.times(parsed.value).div(HUNDRED);
    const discountAmountPaise = roundRupeesToPaise(
      discountRupees,
      `${linePrefix}.discountAmountPaise`
    );
    if (discountAmountPaise > grossPaise) {
      throw new CalculationError(
        'DISCOUNT_EXCEEDS_GROSS',
        'Discount cannot exceed the line gross amount.',
        `${linePrefix}.discount.value`
      );
    }
    return {
      type: 'percentage',
      value: parsed.canonical,
      discountAmountPaise,
      netEnteredPaise: grossPaise - discountAmountPaise,
    };
  }

  if (type === 'fixed') {
    const parsed = parseExactDecimalString(discount?.value, {
      field: `${linePrefix}.discount.value`,
      maxDecimals: 2,
      allowZero: true,
    });
    const discountAmountPaise = roundRupeesToPaise(
      parsed.value,
      `${linePrefix}.discountAmountPaise`
    );
    if (discountAmountPaise > grossPaise) {
      throw new CalculationError(
        'DISCOUNT_EXCEEDS_GROSS',
        'Fixed discount cannot exceed the line gross amount.',
        `${linePrefix}.discount.value`
      );
    }
    return {
      type: 'fixed',
      value: parsed.canonical,
      discountAmountPaise,
      netEnteredPaise: grossPaise - discountAmountPaise,
    };
  }

  throw new CalculationError(
    'INVALID_DISCOUNT_TYPE',
    `Unsupported discount type "${String(type)}".`,
    `${linePrefix}.discount.type`
  );
}
