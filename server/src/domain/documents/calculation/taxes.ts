import {
  CalcDecimal,
  CalculationError,
  assertSafePaise,
  normalizeRateKey,
  parseExactDecimalString,
} from './decimal';
import { roundRupeesToPaise, splitIntraStateTaxPaise } from './rounding';
import type { SupplyKind } from '../validation/indiaStates';

export type TaxCalculationMode = 'non_gst' | 'gst_exclusive' | 'gst_inclusive';
export type TaxClassification =
  | 'taxable'
  | 'non_gst'
  | 'exempt'
  | 'nil_rated'
  | 'zero_rated';

export interface CalculatedLineTax {
  taxCalculationMode: TaxCalculationMode;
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

const ONE = new CalcDecimal(1);
const HUNDRED = new CalcDecimal(100);

export function calculateLineTax(params: {
  netEnteredPaise: number;
  mode: TaxCalculationMode;
  classification: TaxClassification;
  gstRate?: string | null;
  supplyKind?: SupplyKind;
  permittedGstRates?: ReadonlySet<string>;
  linePrefix: string;
}): CalculatedLineTax {
  const { netEnteredPaise, mode, classification, supplyKind, permittedGstRates, linePrefix } = params;
  assertSafePaise(netEnteredPaise, `${linePrefix}.netEnteredPaise`);

  // Defer unsupported statutory classifications explicitly rather than approximating.
  if (
    classification === 'exempt' ||
    classification === 'nil_rated' ||
    classification === 'zero_rated'
  ) {
    throw new CalculationError(
      'UNSUPPORTED_TAX_CLASSIFICATION',
      `Tax classification "${classification}" is not enabled in the initial ordinary domestic scope.`,
      `${linePrefix}.taxClassification`
    );
  }

  if (mode === 'non_gst') {
    if (classification !== 'non_gst') {
      throw new CalculationError(
        'TAX_MODE_MISMATCH',
        'Non-GST lines must use taxClassification "non_gst".',
        `${linePrefix}.taxClassification`
      );
    }
    if (params.gstRate !== undefined && params.gstRate !== null && params.gstRate.trim() !== '') {
      throw new CalculationError(
        'GST_RATE_NOT_ALLOWED',
        'Non-GST lines must not specify a GST rate.',
        `${linePrefix}.gstRate`
      );
    }
    return {
      taxCalculationMode: 'non_gst',
      taxClassification: 'non_gst',
      gstRate: null,
      taxableAmountPaise: 0,
      nonTaxableAmountPaise: netEnteredPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      utgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      lineTotalPaise: netEnteredPaise,
    };
  }

  // GST-exclusive or GST-inclusive ordinary taxable line
  if (classification !== 'taxable') {
    throw new CalculationError(
      'TAX_MODE_MISMATCH',
      'GST-taxed lines must use taxClassification "taxable".',
      `${linePrefix}.taxClassification`
    );
  }
  if (!supplyKind) {
    throw new CalculationError(
      'MISSING_SUPPLY_CONTEXT',
      'Place of supply and supplier state are required for GST calculation.',
      'taxContext.placeOfSupplyCode'
    );
  }

  const parsedRate = parseExactDecimalString(params.gstRate, {
    field: `${linePrefix}.gstRate`,
    maxDecimals: 2,
    maxValue: '100',
    allowZero: true,
  });

  if (permittedGstRates && permittedGstRates.size > 0) {
    const key = normalizeRateKey(parsedRate.canonical);
    if (!permittedGstRates.has(key)) {
      throw new CalculationError(
        'UNPERMITTED_GST_RATE',
        `GST rate ${parsedRate.canonical}% is not enabled in the business tax configuration.`,
        `${linePrefix}.gstRate`
      );
    }
  }

  const netRupees = new CalcDecimal(netEnteredPaise).div(HUNDRED);
  let taxableAmountPaise: number;
  let totalTaxPaise: number;
  let lineTotalPaise: number;

  if (mode === 'gst_exclusive') {
    taxableAmountPaise = netEnteredPaise;
    const taxRupees = netRupees.times(parsedRate.value).div(HUNDRED);
    totalTaxPaise = roundRupeesToPaise(taxRupees, `${linePrefix}.totalTaxPaise`);
    lineTotalPaise = assertSafePaise(
      taxableAmountPaise + totalTaxPaise,
      `${linePrefix}.lineTotalPaise`
    );
  } else {
    // gst_inclusive: taxable = net / (1 + rate/100); totalTax = net - taxable; total === net
    const divisor = ONE.plus(parsedRate.value.div(HUNDRED));
    const taxableRupees = netRupees.div(divisor);
    taxableAmountPaise = roundRupeesToPaise(taxableRupees, `${linePrefix}.taxableAmountPaise`);
    totalTaxPaise = assertSafePaise(
      netEnteredPaise - taxableAmountPaise,
      `${linePrefix}.totalTaxPaise`
    );
    lineTotalPaise = netEnteredPaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let utgstPaise = 0;
  let igstPaise = 0;

  if (supplyKind === 'inter_state_igst') {
    igstPaise = totalTaxPaise;
  } else if (supplyKind === 'intra_state_utgst') {
    const split = splitIntraStateTaxPaise(totalTaxPaise);
    cgstPaise = split.centralPaise;
    utgstPaise = split.localPaise;
  } else {
    const split = splitIntraStateTaxPaise(totalTaxPaise);
    cgstPaise = split.centralPaise;
    sgstPaise = split.localPaise;
  }

  return {
    taxCalculationMode: mode,
    taxClassification: 'taxable',
    gstRate: parsedRate.canonical,
    taxableAmountPaise,
    nonTaxableAmountPaise: 0,
    cgstPaise,
    sgstPaise,
    utgstPaise,
    igstPaise,
    totalTaxPaise,
    lineTotalPaise,
  };
}
