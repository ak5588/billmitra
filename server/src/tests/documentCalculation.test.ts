import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CALCULATION_VERSION,
  calculateDocument,
  CalculationError,
  MAX_DOCUMENT_LINES,
} from '../domain/documents/calculation';

describe('BillMitra V2 Phase 5 — Pure Monetary Calculation Engine (INR_LINE_V1)', () => {
  it('matches all required worked examples exactly', () => {
    // 1. Non-GST: 1 × 1000.00 = 1000.00, GST 0.00
    const nonGst = calculateDocument({
      taxMode: 'non_gst',
      lines: [
        { lineId: 'l1', quantity: '1', unitRate: '1000.00', taxClassification: 'non_gst' },
      ],
    });
    assert.equal(nonGst.calculationVersion, CALCULATION_VERSION);
    assert.equal(nonGst.totals.nonTaxableAmountPaise, 100000);
    assert.equal(nonGst.totals.taxableAmountPaise, 0);
    assert.equal(nonGst.totals.totalTaxPaise, 0);
    assert.equal(nonGst.totals.grandTotalPaise, 100000);
    assert.equal(nonGst.totals.roundingAdjustmentPaise, 0);

    // 2. GST-exclusive: 1 × 1000.00 @ 18% intra-state -> 1000.00 + 90 + 90 = 1180.00
    const gstExcl = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      permittedGstRates: ['0', '5', '12', '18', '28'],
      lines: [
        {
          lineId: 'l1',
          quantity: '1',
          unitRate: '1000.00',
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.equal(gstExcl.totals.taxableAmountPaise, 100000);
    assert.equal(gstExcl.totals.cgstPaise, 9000);
    assert.equal(gstExcl.totals.sgstPaise, 9000);
    assert.equal(gstExcl.totals.utgstPaise, 0);
    assert.equal(gstExcl.totals.igstPaise, 0);
    assert.equal(gstExcl.totals.totalTaxPaise, 18000);
    assert.equal(gstExcl.totals.grandTotalPaise, 118000);

    // 3. GST-inclusive: 1 × 1180.00 @ 18% -> base 1000.00, tax 180.00, total 1180.00
    const gstIncl = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'l1',
          quantity: '1',
          unitRate: '1180.00',
          taxClassification: 'taxable',
          priceIncludesGst: true,
          gstRate: '18',
        },
      ],
    });
    assert.equal(gstIncl.totals.taxableAmountPaise, 100000);
    assert.equal(gstIncl.totals.totalTaxPaise, 18000);
    assert.equal(gstIncl.totals.cgstPaise, 9000);
    assert.equal(gstIncl.totals.sgstPaise, 9000);
    assert.equal(gstIncl.totals.grandTotalPaise, 118000);

    // 4. Percentage discount: 1 × 1000.00 - 10% = 900.00 @ 18% -> tax 162.00, total 1062.00
    const pctDisc = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'l1',
          quantity: '1',
          unitRate: '1000.00',
          discount: { type: 'percentage', value: '10' },
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.equal(pctDisc.totals.discountAmountPaise, 10000);
    assert.equal(pctDisc.totals.taxableAmountPaise, 90000);
    assert.equal(pctDisc.totals.totalTaxPaise, 16200);
    assert.equal(pctDisc.totals.grandTotalPaise, 106200);

    // 5. Fixed discount: 1 × 1000.00 - 100.00 = 900.00 @ 18% -> total 1062.00
    const fixedDisc = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'l1',
          quantity: '1',
          unitRate: '1000.00',
          discount: { type: 'fixed', value: '100.00' },
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.equal(fixedDisc.totals.discountAmountPaise, 10000);
    assert.equal(fixedDisc.totals.taxableAmountPaise, 90000);
    assert.equal(fixedDisc.totals.totalTaxPaise, 16200);
    assert.equal(fixedDisc.totals.grandTotalPaise, 106200);

    // 6. Fractional quantity half-up: 2.5000 × 125.7500 = 314.375 -> 314.38
    const frac = calculateDocument({
      taxMode: 'non_gst',
      lines: [
        {
          lineId: 'l1',
          quantity: '2.5000',
          unitRate: '125.7500',
          taxClassification: 'non_gst',
        },
      ],
    });
    assert.equal(frac.totals.nonTaxableAmountPaise, 31438);
    assert.equal(frac.totals.grandTotalPaise, 31438);
  });

  it('handles UTGST, IGST, odd-paise allocation, inclusive discounts, mixed basis, and reconciliation invariants', () => {
    // Intra-state UT without legislature (Chandigarh 04) -> CGST + UTGST
    const utgst = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '04',
      placeOfSupplyCode: '04',
      lines: [
        {
          lineId: 'l1',
          quantity: '1',
          unitRate: '0.05', // 5 paise @ 18% = 0.9 paise -> 1 paisa total -> CGST 1, UTGST 0
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.equal(utgst.supplyKind, 'intra_state_utgst');
    assert.equal(utgst.totals.totalTaxPaise, 1);
    assert.equal(utgst.totals.cgstPaise, 1);
    assert.equal(utgst.totals.utgstPaise, 0);
    assert.equal(utgst.totals.sgstPaise, 0);
    assert.equal(utgst.totals.igstPaise, 0);
    assert.equal(utgst.totals.grandTotalPaise, 6);

    // Inter-state (Maharashtra 27 -> Gujarat 24) -> IGST only
    const igst = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '24',
      lines: [
        {
          lineId: 'l1',
          quantity: '3',
          unitRate: '100.00',
          taxClassification: 'taxable',
          priceIncludesGst: true,
          gstRate: '12',
        },
      ],
    });
    assert.equal(igst.supplyKind, 'inter_state_igst');
    assert.equal(igst.totals.cgstPaise, 0);
    assert.equal(igst.totals.sgstPaise, 0);
    assert.equal(igst.totals.igstPaise, igst.totals.totalTaxPaise);
    assert.equal(igst.totals.taxableAmountPaise + igst.totals.totalTaxPaise, 30000);
    assert.equal(igst.totals.grandTotalPaise, 30000);

    // Mixed inclusive & exclusive + fixed discount on inclusive + multiple rates
    const mixed = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'a',
          quantity: '1',
          unitRate: '1280.00',
          discount: { type: 'fixed', value: '100.00' }, // net inclusive = 1180.00 @ 18%
          taxClassification: 'taxable',
          priceIncludesGst: true,
          gstRate: '18',
        },
        {
          lineId: 'b',
          quantity: '2',
          unitRate: '500.00', // net exclusive = 1000.00 @ 5% -> 50.00 tax
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '5',
        },
        {
          lineId: 'c',
          quantity: '1',
          unitRate: '250.00',
          discount: { type: 'percentage', value: '100' }, // full discount -> 0 total
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.equal(mixed.totals.hasMixedPriceBasis, true);
    assert.equal(mixed.totals.taxableAmountPaise, 200000);
    assert.equal(mixed.totals.totalTaxPaise, 23000);
    assert.equal(mixed.totals.grandTotalPaise, 223000);
    assert.equal(
      mixed.totals.cgstPaise + mixed.totals.sgstPaise + mixed.totals.utgstPaise + mixed.totals.igstPaise,
      mixed.totals.totalTaxPaise
    );

    // Deterministic repeat produces deep-equal result
    const repeat = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'a',
          quantity: '1',
          unitRate: '1280.00',
          discount: { type: 'fixed', value: '100.00' },
          taxClassification: 'taxable',
          priceIncludesGst: true,
          gstRate: '18',
        },
        {
          lineId: 'b',
          quantity: '2',
          unitRate: '500.00',
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '5',
        },
        {
          lineId: 'c',
          quantity: '1',
          unitRate: '250.00',
          discount: { type: 'percentage', value: '100' },
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
    });
    assert.deepEqual(mixed, repeat);
  });

  it('rejects invalid decimals, overflows, unsupported classifications, unpermitted rates, and excessive lines', () => {
    const expectCalcErr = (fn: () => unknown, expectedCode?: string) => {
      assert.throws(fn, (err: unknown) => {
        assert.ok(err instanceof CalculationError, `Expected CalculationError, got ${String(err)}`);
        if (expectedCode) assert.equal(err.code, expectedCode);
        return true;
      });
    };

    // Scientific notation, negative, >4 decimals, zero qty when disallowed
    for (const badQty of ['1e2', '-1', '1.12345', '0', 'abc', '']) {
      expectCalcErr(() =>
        calculateDocument({
          taxMode: 'non_gst',
          allowZeroQuantity: false,
          lines: [{ lineId: 'l', quantity: badQty, unitRate: '10', taxClassification: 'non_gst' }],
        })
      );
    }

    // Percentage > 100 and fixed discount > gross
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'non_gst',
          lines: [
            {
              lineId: 'l',
              quantity: '1',
              unitRate: '100',
              discount: { type: 'percentage', value: '100.01' },
              taxClassification: 'non_gst',
            },
          ],
        }),
      'AMOUNT_OVERFLOW'
    );
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'non_gst',
          lines: [
            {
              lineId: 'l',
              quantity: '1',
              unitRate: '100',
              discount: { type: 'fixed', value: '100.01' },
              taxClassification: 'non_gst',
            },
          ],
        }),
      'DISCOUNT_EXCEEDS_GROSS'
    );

    // Fixed discount >2 decimal precision
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'non_gst',
          lines: [
            {
              lineId: 'l',
              quantity: '1',
              unitRate: '100',
              discount: { type: 'fixed', value: '10.123' },
              taxClassification: 'non_gst',
            },
          ],
        }),
      'INVALID_DECIMAL_PRECISION'
    );

    // Monetary overflow
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'non_gst',
          lines: [
            {
              lineId: 'l',
              quantity: '999999',
              unitRate: '999999',
              taxClassification: 'non_gst',
            },
          ],
        }),
      'AMOUNT_OVERFLOW'
    );

    // Unsupported classifications
    for (const cls of ['exempt', 'nil_rated', 'zero_rated'] as const) {
      expectCalcErr(
        () =>
          calculateDocument({
            taxMode: 'gst',
            supplierStateCode: '27',
            placeOfSupplyCode: '27',
            lines: [
              {
                lineId: 'l',
                quantity: '1',
                unitRate: '100',
                taxClassification: cls,
                gstRate: '0',
              },
            ],
          }),
        'UNSUPPORTED_TAX_CLASSIFICATION'
      );
    }

    // Unpermitted GST rate
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'gst',
          supplierStateCode: '27',
          placeOfSupplyCode: '27',
          permittedGstRates: ['5', '18'],
          lines: [
            {
              lineId: 'l',
              quantity: '1',
              unitRate: '100',
              taxClassification: 'taxable',
              gstRate: '12',
            },
          ],
        }),
      'UNPERMITTED_GST_RATE'
    );

    // Too many lines (> 200)
    expectCalcErr(
      () =>
        calculateDocument({
          taxMode: 'non_gst',
          lines: Array.from({ length: MAX_DOCUMENT_LINES + 1 }, (_, i) => ({
            lineId: `l${i}`,
            quantity: '1',
            unitRate: '10',
            taxClassification: 'non_gst' as const,
          })),
        }),
      'TOO_MANY_LINES'
    );

    // Performance sanity check for max 200 lines
    const t0 = performance.now();
    const maxDoc = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: Array.from({ length: MAX_DOCUMENT_LINES }, (_, i) => ({
        lineId: `l${i}`,
        quantity: '3.2500',
        unitRate: '499.7500',
        discount: { type: 'percentage' as const, value: '5.5' },
        taxClassification: 'taxable' as const,
        priceIncludesGst: i % 2 === 0,
        gstRate: '18',
      })),
    });
    const elapsedMs = performance.now() - t0;
    assert.equal(maxDoc.lines.length, 200);
    assert.ok(elapsedMs < 500, `Expected 200-line calculation < 500ms, got ${elapsedMs.toFixed(2)}ms`);

    // Equivalent rate representations: '18' in business config accepts '18.00' on line
    const equivRate = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      permittedGstRates: ['18'],
      lines: [
        {
          lineId: 'eq',
          quantity: '1',
          unitRate: '100.00',
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18.00',
        },
      ],
    });
    assert.equal(equivRate.totals.totalTaxPaise, 1800);

    // Comparative odd-paise evidence for qualified GST review:
    // ₹1.00 @ 5% intra-state:
    //   INR_LINE_V1 rounds totalTax (5 paise) first, then allocates residual paisa to CGST -> CGST 3p, SGST 2p (sum 5p).
    //   Independent component rounding (2.5p each half-up) would yield CGST 3p + SGST 3p = 6p (1p higher than totalTax).
    const oddPaise = calculateDocument({
      taxMode: 'gst',
      supplierStateCode: '27',
      placeOfSupplyCode: '27',
      lines: [
        {
          lineId: 'odd',
          quantity: '1',
          unitRate: '1.00',
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '5',
        },
      ],
    });
    assert.equal(oddPaise.totals.totalTaxPaise, 5);
    assert.equal(oddPaise.totals.cgstPaise, 3);
    assert.equal(oddPaise.totals.sgstPaise, 2);
    assert.equal(oddPaise.totals.cgstPaise + oddPaise.totals.sgstPaise, oddPaise.totals.totalTaxPaise);
    const independentHalfUpSum = Math.floor(2.5 + 0.5) + Math.floor(2.5 + 0.5);
    assert.equal(independentHalfUpSum, 6);
    assert.notEqual(oddPaise.totals.totalTaxPaise, independentHalfUpSum);
  });
});
