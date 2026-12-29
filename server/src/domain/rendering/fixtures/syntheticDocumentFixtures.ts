import zlib from 'zlib';
import { calculateDocument } from '../../documents/calculation';
import { amountInWordsINR } from '../shared/amountInWords';
import { formatIndianRupeesFromPaise } from '../shared/currencyFormatter';
import { RENDER_VERSION, type RenderDocumentDTO } from '../dto/renderDocumentDto';

export const SYNTHETIC_FIXTURE_KEYS = [
  'gst_exclusive',
  'gst_inclusive',
  'non_gst',
  'inter_state',
  'multi_rate',
  'multi_page',
  'long_description',
  'quotation',
  'challan',
] as const;

export type SyntheticFixtureKey = (typeof SYNTHETIC_FIXTURE_KEYS)[number];

const PREVIEW_BANNER = 'SYNTHETIC TEMPLATE PREVIEW — NOT AN ISSUED DOCUMENT';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeSolidPngDataUrl(w: number, h: number, r: number, g: number, b: number): string {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const off = y * (1 + w * 3);
    for (let x = 0; x < w; x++) {
      raw[off + 1 + x * 3] = r;
      raw[off + 2 + x * 3] = g;
      raw[off + 3 + x * 3] = b;
    }
  }
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

// Generated once in memory — zero external URLs or client assets ever accessed.
const SYNTHETIC_BRANDING = {
  logoDataUrl: makeSolidPngDataUrl(80, 80, 23, 37, 84),
  signatureDataUrl: makeSolidPngDataUrl(140, 48, 37, 99, 235),
  stampDataUrl: makeSolidPngDataUrl(64, 64, 15, 23, 42),
  paymentQrDataUrl: makeSolidPngDataUrl(72, 72, 30, 41, 59),
};

export function buildSyntheticRenderFixture(
  fixtureKey: SyntheticFixtureKey,
  templateIdentity: RenderDocumentDTO['templateIdentity']
): RenderDocumentDTO {
  const isQuotation = fixtureKey === 'quotation';
  const isChallan = fixtureKey === 'challan';
  const isNonGst = fixtureKey === 'non_gst' || isChallan;
  const isInterState = fixtureKey === 'inter_state';
  const isInclusive = fixtureKey === 'gst_inclusive';

  const lineSpecs =
    fixtureKey === 'multi_page'
      ? Array.from({ length: 42 }, (_, i) => ({
          lineId: `mp-${i + 1}`,
          name: `Industrial Flanged Valve Assembly #${i + 1}`,
          description: `Standard stainless steel body, pressure tested PN40, lot batch #SYN-${100 + i}`,
          hsnSacCode: '8481',
          unit: 'PCS',
          quantity: '2.0000',
          unitRate: '1250.00',
          discount: i % 5 === 0 ? { type: 'percentage' as const, value: '10' } : undefined,
          taxClassification: isNonGst ? ('non_gst' as const) : ('taxable' as const),
          priceIncludesGst: isInclusive,
          gstRate: isNonGst ? null : i % 2 === 0 ? '18' : '12',
        }))
      : fixtureKey === 'long_description'
        ? [
            {
              lineId: 'ld-1',
              name: 'Custom CNC Precision Machined Heavy-Duty Manifold Block',
              description:
                'Full engineering specification: forged SS-316L billet, 5-axis CNC boring, ultrasonic NDT inspection, surface passivated finish, hydro-tested at 45 bar, delivered with dimensional calibration sheet and synthetic sample traceability tag for multi-line wrapping stress verification.',
              hsnSacCode: '84818090',
              unit: 'SET',
              quantity: '3.5000',
              unitRate: '14850.2500',
              discount: { type: 'fixed' as const, value: '1000.00' },
              taxClassification: 'taxable' as const,
              priceIncludesGst: false,
              gstRate: '18',
            },
          ]
        : fixtureKey === 'multi_rate'
          ? [
              {
                lineId: 'mr-1',
                name: 'Precision Ball Valve (DN50)',
                description: 'SS-304 Industrial Grade',
                hsnSacCode: '8481',
                unit: 'PCS',
                quantity: '2',
                unitRate: '1000.00',
                taxClassification: 'taxable' as const,
                priceIncludesGst: false,
                gstRate: '18',
              },
              {
                lineId: 'mr-2',
                name: 'Protective Packaging Kit',
                description: 'Standard foam & corrugated carton',
                hsnSacCode: '4819',
                unit: 'BOX',
                quantity: '4',
                unitRate: '250.00',
                discount: { type: 'percentage' as const, value: '5' },
                taxClassification: 'taxable' as const,
                priceIncludesGst: false,
                gstRate: '12',
              },
              {
                lineId: 'mr-3',
                name: 'Gasket Ring Set',
                description: 'PTFE sealing kit',
                hsnSacCode: '8484',
                unit: 'SET',
                quantity: '5',
                unitRate: '100.00',
                taxClassification: 'taxable' as const,
                priceIncludesGst: false,
                gstRate: '5',
              },
            ]
          : [
              {
                lineId: 's-1',
                name: isChallan ? 'CNC Machined Housing (For Job Work)' : 'Industrial Ball Valve (DN25)',
                description: isChallan ? 'Supplied for heat treatment & coating' : 'Standard sample item',
                hsnSacCode: '8481',
                unit: 'PCS',
                quantity: '2.5000',
                unitRate: isInclusive ? '1180.00' : '1000.00',
                discount: isChallan ? undefined : { type: 'percentage' as const, value: '10' },
                taxClassification: isNonGst ? ('non_gst' as const) : ('taxable' as const),
                priceIncludesGst: isInclusive,
                gstRate: isNonGst ? null : '18',
              },
              {
                lineId: 's-2',
                name: isChallan ? 'Steel Bracket Sub-Assembly' : 'Installation & Commissioning Service',
                description: 'Synthetic demo line item',
                hsnSacCode: isChallan ? '7326' : '9987',
                unit: isChallan ? 'NOS' : 'JOB',
                quantity: '1',
                unitRate: '1500.00',
                taxClassification: isNonGst ? ('non_gst' as const) : ('taxable' as const),
                priceIncludesGst: isInclusive,
                gstRate: isNonGst ? null : '18',
              },
            ];

  const calc = calculateDocument({
    taxMode: isNonGst ? 'non_gst' : 'gst',
    supplierStateCode: '27',
    placeOfSupplyCode: isInterState ? '24' : '27',
    allowZeroQuantity: false,
    lines: lineSpecs.map((l) => ({
      lineId: l.lineId,
      quantity: l.quantity,
      unitRate: l.unitRate,
      discount: l.discount,
      taxClassification: l.taxClassification,
      priceIncludesGst: l.priceIncludesGst,
      gstRate: l.gstRate,
    })),
  });

  return {
    renderVersion: RENDER_VERSION,
    calculationVersion: calc.calculationVersion,
    isSyntheticPreview: true,
    previewBannerText: PREVIEW_BANNER,
    documentType: isQuotation ? 'quotation' : isChallan ? 'challan' : 'invoice',
    documentTitle: isQuotation
      ? 'QUOTATION'
      : isChallan
        ? 'DELIVERY CHALLAN'
        : isNonGst
          ? 'COMMERCIAL INVOICE'
          : 'TAX INVOICE',
    documentClassification: isQuotation
      ? 'quotation'
      : isChallan
        ? 'delivery_challan'
        : isNonGst
          ? 'non_gst_invoice'
          : 'gst_tax_invoice',
    documentStatus: 'preview',
    documentNumber: 'SAMPLE-PREVIEW',
    documentDate: '2026-12-29',
    placeOfSupply: isNonGst
      ? null
      : { code: isInterState ? '24' : '27', name: isInterState ? 'Gujarat' : 'Maharashtra' },
    supplyKind: calc.supplyKind,
    issuer: {
      companyName: 'Sample Engineering Pvt Ltd',
      tradeName: 'Synthetic Demo Company',
      addressLines: ['Plot 12, Industrial Estate, MIDC', 'Pune, Maharashtra (27)', 'PIN: 411026'],
      gstin: isNonGst ? '' : '27AABCS0000A1Z5',
      pan: 'AABCS0000A',
      mobile: '+91 90000 00000',
      email: 'preview@example.invalid',
      website: '',
      banking: isChallan
        ? null
        : {
            bankName: 'Sample Bank of India',
            accountHolderName: 'Sample Engineering Pvt Ltd',
            accountNumber: '0000111122223333',
            ifsc: 'SBIN0000001',
            upiId: 'sample@upi',
          },
    },
    recipient: {
      name: 'Demo Buyer Industries',
      contactPerson: 'Sample Contact',
      phone: '+91 91111 11111',
      email: 'buyer@example.invalid',
      gstin: isNonGst ? '' : isInterState ? '24AABCD0000B1Z2' : '27AABCD0000B1Z8',
      pan: 'AABCD0000B',
      billingAddressLines: [
        'Suite 404, Business Park',
        isInterState ? 'Ahmedabad, Gujarat (24)' : 'Mumbai, Maharashtra (27)',
        isInterState ? 'PIN: 380009' : 'PIN: 400001',
      ],
      shippingAddressLines: [
        'Warehouse Gate 2, Logistics Hub',
        isInterState ? 'Ahmedabad, Gujarat (24)' : 'Thane, Maharashtra (27)',
      ],
    },
    lines: calc.lines.map((c, idx) => ({
      index: idx + 1,
      name: lineSpecs[idx].name,
      description: lineSpecs[idx].description,
      hsnSacCode: lineSpecs[idx].hsnSacCode,
      unit: lineSpecs[idx].unit,
      quantity: c.quantity,
      unitRate: c.unitRate,
      enteredPriceBasis: c.enteredPriceBasis,
      discountDisplay:
        c.discountType === 'percentage' && c.discountValue
          ? `${c.discountValue}%`
          : c.discountType === 'fixed' && c.discountAmountPaise > 0
            ? formatIndianRupeesFromPaise(c.discountAmountPaise)
            : '—',
      discountAmountPaise: c.discountAmountPaise,
      taxableAmountPaise: c.taxableAmountPaise,
      gstRate: c.gstRate,
      cgstPaise: c.cgstPaise,
      sgstPaise: c.sgstPaise,
      utgstPaise: c.utgstPaise,
      igstPaise: c.igstPaise,
      totalTaxPaise: c.totalTaxPaise,
      lineTotalPaise: c.lineTotalPaise,
    })),
    totals: {
      ...calc.totals,
      grandTotalFormatted: formatIndianRupeesFromPaise(calc.totals.grandTotalPaise),
      amountInWords: amountInWordsINR(calc.totals.grandTotalPaise),
    },
    terms: '1. Synthetic preview only — not valid for tax or billing.\n2. Sample terms displayed for layout inspection.',
    notes: 'Prepared with dummy data using BillMitra INR_LINE_V1 engine.',
    typeMeta: isQuotation
      ? { validityDays: '30 Days (Sample)', referenceNumber: 'RFQ-DEMO-01' }
      : isChallan
        ? { movementPurpose: 'Job Work (Sample)', referenceNumber: 'JW-DEMO-01' }
        : undefined,
    branding: SYNTHETIC_BRANDING,
    templateIdentity,
  };
}
