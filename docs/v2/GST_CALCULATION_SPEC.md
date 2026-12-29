# BillMitra V2 — GST & Monetary Calculation Specification (Phase 5 As-Built)

**Calculation Version:** `INR_LINE_V1`  
**Verification Date:** 28 December 2026  
**Status:** Engineering specification implemented and unit-tested. **NOT legal/tax advice. Production GST billing requires independent review by a qualified GST professional.**

## 1. Official Source References (Verified 28 December 2026)
| Source | Governing Provision | Relevance |
| --- | --- | --- |
| CBIC — CGST Act, 2017 | **Section 15(1), 15(3)(a)** | Transaction value; discounts recorded on the tax invoice before/at time of supply are excluded from taxable value. Post-supply discounts (`15(3)(b)`) require credit notes & buyer ITC reversal (deferred). |
| CBIC — CGST Act, 2017 | **Section 31** | Tax invoice issuance obligations for taxable supplies. |
| CBIC — CGST Rules, 2017 | **Rule 46(b)** | Consecutive serial number **≤ 16 characters**, alphanumeric + `-` and `/` only, unique per financial year; multiple series permitted. |
| CBIC — IGST Act, 2017 | **Sections 7 & 8** | Intra-state (`CGST + SGST` or `CGST + UTGST`) vs inter-state (`IGST`) determination from supplier location and place of supply. |
| CBIC / GSTN State Code List | Codes `01`–`38` | UTs without legislature (`CGST + UTGST`): `04` Chandigarh, `26` Dadra & Nagar Haveli and Daman & Diu, `31` Lakshadweep, `35` Andaman & Nicobar Islands, `38` Ladakh. Code `97` (Other Territory) deferred. |

> **Separation of engineering policy vs statutory rules:** Two-decimal paise quantization, `ROUND_HALF_UP`, residual odd-paise allocation to CGST, and `INR_LINE_V1` line-by-line aggregation are **internal engineering conventions**, not statutory mandates. Confirm with a qualified GST professional before production GST billing.

## 2. Supported vs Out-of-Scope Tax Scenarios
- **Supported:** Ordinary domestic **GST** (regular GST-registered supplier only, `gst_exclusive` and `gst_inclusive` pricing, `taxable` classification, intra-state `CGST+SGST`, intra-state UT `CGST+UTGST`, inter-state `IGST`) and approved **non-GST** commercial invoices (zero GST).
- **Explicitly Rejected / Deferred:** Bill of supply, composition billing (`composition` rejected at issuance), exports/SEZ/imports, reverse charge, compensation cess, `exempt` / `nil_rated` / `zero_rated` classifications, overall document discounts, post-issuance discounts, credit/debit notes, and automatic whole-rupee round-off.
- **Unconfigured businesses fail closed:** `registrationCategory` is **never** inferred from the presence of a GSTIN. Super Admin must explicitly configure `registrationCategory`, `registrationStateCode`, `permittedTaxModes`, and `permittedGstRates`.

## 3. Exact Numeric Representation (`server/src/domain/documents/calculation/`)
- Library: **`decimal.js`** (`CalcDecimal = Decimal.clone({ precision: 40, rounding: ROUND_HALF_UP })` — isolated clone, zero global mutation).
- Authoritative final monetary storage: **integer paise** (`MAX_MONEY_PAISE = 9,999,999,999,999` = `₹99,999,999,999.99` ≈ **₹10,000 crore**, specifically `9,999.999999999 crore`, safely within JS `Number.MAX_SAFE_INTEGER`).
- Input decimal strings:
  - `quantity`: `0..4` decimals (max integer `999,999,999`), zero disallowed at issuance.
  - `unitRate`: `0..4` decimals (max integer `999,999,999`, matching Phase 4 `Decimal128`).
  - Fixed discount: `0..2` decimals.
  - Percentage discount: `0..4` decimals (`0 <= pct <= 100`).
  - `gstRate`: `0..2` decimals (`0 <= rate <= 100`), checked against business `permittedGstRates` when configured.
- Rejected: numbers (non-strings), scientific notation (`e`/`E`), leading `+`, negatives, malformed strings, `NaN`/`Infinity`, excess precision, overflow, `> 200` lines.

## 4. Exact Order of Operations (`INR_LINE_V1`)
1. **Extended gross:** `lineGrossPaise = ROUND_HALF_UP(quantity × unitRate × 100)`.
2. **Discount (at most one per line):**
   - `none`: `discountAmountPaise = 0`.
   - `percentage`: `ROUND_HALF_UP(lineGrossRupees × pct / 100 × 100)`.
   - `fixed`: exact paise.
   - Rejects `discountAmountPaise > lineGrossPaise`.
3. **Net entered amount:** `netEnteredPaise = lineGrossPaise - discountAmountPaise`.
4. **Tax calculation:**
   - `non_gst`: `nonTaxableAmountPaise = netEnteredPaise`, `taxableAmountPaise = 0`, GST = `0`, `lineTotalPaise = netEnteredPaise`.
   - `gst_exclusive`: `taxableAmountPaise = netEnteredPaise`, `totalTaxPaise = ROUND_HALF_UP(taxableRupees × rate / 100 × 100)`, `lineTotalPaise = taxableAmountPaise + totalTaxPaise`.
   - `gst_inclusive`: `taxableAmountPaise = ROUND_HALF_UP(netRupees / (1 + rate / 100) × 100)`, `totalTaxPaise = netEnteredPaise - taxableAmountPaise`, `lineTotalPaise = netEnteredPaise` (inclusive total never drifts!).
5. **Component allocation:**
   - Inter-state: `igstPaise = totalTaxPaise`.
   - Intra-state (state / UT with legislature): `cgstPaise = ceil(totalTaxPaise / 2)`, `sgstPaise = totalTaxPaise - cgstPaise`.
   - Intra-state (UT without legislature): `cgstPaise = ceil(totalTaxPaise / 2)`, `utgstPaise = totalTaxPaise - cgstPaise`.
   - Never combines IGST with CGST/SGST/UTGST on the same line.
6. **Document aggregation:** Sum authoritative rounded line amounts directly. `roundingAdjustmentPaise = 0`. `hasMixedPriceBasis` flags documents mixing inclusive and exclusive lines.
7. **Reconciliation invariants (enforced before returning):**
   - `cgstPaise + sgstPaise + utgstPaise + igstPaise === totalTaxPaise`
   - `taxableAmountPaise + nonTaxableAmountPaise + totalTaxPaise + roundingAdjustmentPaise === grandTotalPaise`

## 5. Worked Examples (Verified in `documentCalculation.test.ts`)
| Scenario | Inputs | Expected Output (INR / paise) |
| --- | --- | --- |
| Non-GST | Qty `1`, Rate `1000.00` | Total `1000.00` (`100000`), GST `0.00` |
| GST-exclusive | Qty `1`, Rate `1000.00`, `18%` intra-state | Taxable `1000.00`, CGST `90.00`, SGST `90.00`, Total `1180.00` |
| GST-inclusive | Qty `1`, Rate `1180.00`, `18%` intra-state | Taxable `1000.00`, CGST `90.00`, SGST `90.00`, Total `1180.00` |
| % discount | Qty `1`, Rate `1000.00`, `10%` off, `18%` excl. | Discount `100.00`, Taxable `900.00`, GST `162.00`, Total `1062.00` |
| Fixed discount | Qty `1`, Rate `1000.00`, `₹100.00` off, `18%` excl. | Discount `100.00`, Taxable `900.00`, GST `162.00`, Total `1062.00` |
| Fractional half-up | Qty `2.5000`, Rate `125.7500`, non-GST | Exact `314.375` → Total `314.38` (`31438`) |
| Odd-paise UT split | Qty `1`, Rate `0.05`, `18%`, Chandigarh (`04`) | Tax `0.009` → `1` paisa: CGST `1` paisa, UTGST `0`, Total `0.06` |
| Comparative odd-paise (`₹1.00 @ 5%` intra-state) | `INR_LINE_V1`: round `totalTax` (`5p`) then split → CGST `3p`, SGST `2p` (sum `5p`) | Independent component rounding (`2.5p` half-up each) → CGST `3p` + SGST `3p` = `6p` (`1p` higher than `totalTax`) |

## 6. Statutory Review Checklist Before Production GST Use
1. Confirm applicable invoice particulars under CGST Rule 46 for each pilot business.
2. Confirm odd-paise rounding/split preference and whether whole-rupee round-off is required later.
3. Confirm HSN/SAC digit-length thresholds based on each business's aggregate annual turnover.
4. Confirm place-of-supply edge cases (bill-to/ship-to, services) for actual pilot transactions.
5. Confirm whether any pilot business requires e-invoicing, e-way bill, RCM, cess, composition, or export workflows.
