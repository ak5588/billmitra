import type { DocumentDTO, DocumentType } from '../../../types/document';
import type { MasterAddress } from '../../../types/master';
import { getIndiaStateInfo } from '../../documents/validation/indiaStates';
import { amountInWordsINR } from '../shared/amountInWords';
import { formatIndianRupeesFromPaise } from '../shared/currencyFormatter';

export const RENDER_VERSION = 'PDF_V1' as const;

export interface RenderBrandingImages {
  logoDataUrl?: string | null;
  signatureDataUrl?: string | null;
  stampDataUrl?: string | null;
  paymentQrDataUrl?: string | null;
}

export interface RenderLineDTO {
  index: number;
  name: string;
  description: string;
  hsnSacCode: string;
  unit: string;
  quantity: string;
  unitRate: string;
  enteredPriceBasis: 'non_gst' | 'gst_exclusive' | 'gst_inclusive';
  discountDisplay: string;
  discountAmountPaise: number;
  taxableAmountPaise: number;
  gstRate: string | null;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
}

export interface RenderDocumentDTO {
  renderVersion: typeof RENDER_VERSION;
  calculationVersion: string;
  isSyntheticPreview: boolean;
  previewBannerText: string | null;
  documentType: DocumentType;
  documentTitle: string;
  documentClassification: 'gst_tax_invoice' | 'non_gst_invoice' | 'quotation' | 'delivery_challan';
  documentStatus: 'draft' | 'issuance_pending' | 'issued' | 'preview';
  documentNumber: string;
  documentDate: string;
  placeOfSupply: {
    code: string;
    name: string;
  } | null;
  supplyKind: 'intra_state_sgst' | 'intra_state_utgst' | 'inter_state_igst' | null;
  issuer: {
    companyName: string;
    tradeName: string;
    addressLines: string[];
    gstin: string;
    pan: string;
    mobile: string;
    email: string;
    website: string;
    banking: {
      bankName: string;
      accountHolderName: string;
      accountNumber: string;
      ifsc: string;
      upiId: string;
    } | null;
  };
  recipient: {
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    gstin: string;
    pan: string;
    billingAddressLines: string[];
    shippingAddressLines: string[];
  };
  lines: RenderLineDTO[];
  totals: {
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
    grandTotalFormatted: string;
    amountInWords: string;
  };
  terms: string;
  notes: string;
  typeMeta?: {
    validityDays?: string;
    movementPurpose?: string;
    referenceNumber?: string;
  };
  branding: RenderBrandingImages;
  templateIdentity: {
    templateKey: string;
    versionNumber: number;
    rendererKey: string;
    rendererVersion: number;
  };
}

export function formatAddressLines(addr?: Partial<MasterAddress> & { district?: string; country?: string }): string[] {
  if (!addr) return [];
  const line3 = [addr.city, addr.district, addr.state, addr.stateCode ? `(${addr.stateCode})` : '']
    .filter((v) => v && v.trim())
    .join(', ');
  return [
    addr.line1 || '',
    addr.line2 || '',
    line3,
    addr.pinCode ? `PIN: ${addr.pinCode}` : '',
    addr.country && addr.country !== 'India' ? addr.country : '',
  ].filter((l) => l.trim() !== '');
}

/**
 * Builds an immutable RenderDocumentDTO from an authoritative persisted DocumentDTO snapshot.
 * Presentation only — NEVER recalculates GST, discounts, or totals.
 */
export function buildRenderDocumentDtoFromSnapshot(params: {
  document: DocumentDTO;
  branding: RenderBrandingImages;
  templateIdentity: RenderDocumentDTO['templateIdentity'];
}): RenderDocumentDTO {
  const { document: doc, branding, templateIdentity } = params;
  const isGst = doc.taxContext.taxMode === 'gst';

  let documentTitle = 'COMMERCIAL INVOICE';
  let documentClassification: RenderDocumentDTO['documentClassification'] = 'non_gst_invoice';
  if (doc.type === 'quotation') {
    documentTitle = 'QUOTATION';
    documentClassification = 'quotation';
  } else if (doc.type === 'challan') {
    documentTitle = 'DELIVERY CHALLAN';
    documentClassification = 'delivery_challan';
  } else if (isGst) {
    documentTitle = 'TAX INVOICE';
    documentClassification = 'gst_tax_invoice';
  }

  const posInfo = doc.taxContext.placeOfSupplyCode
    ? getIndiaStateInfo(doc.taxContext.placeOfSupplyCode)
    : undefined;

  const issuerBank = doc.issuerSnapshot?.banking;
  const hasBanking = Boolean(
    issuerBank &&
      (issuerBank.bankName ||
        issuerBank.accountNumber ||
        issuerBank.ifsc ||
        issuerBank.upiId)
  );

  return {
    renderVersion: RENDER_VERSION,
    calculationVersion: doc.calculationVersion,
    isSyntheticPreview: false,
    previewBannerText: null,
    documentType: doc.type,
    documentTitle,
    documentClassification,
    documentStatus: doc.status,
    documentNumber: doc.documentNumber || 'DRAFT (Unnumbered)',
    documentDate: doc.documentDate || '',
    placeOfSupply: doc.taxContext.placeOfSupplyCode
      ? {
          code: doc.taxContext.placeOfSupplyCode,
          name: posInfo?.name || doc.taxContext.placeOfSupplyCode,
        }
      : null,
    supplyKind: doc.taxContext.supplyKind,
    issuer: {
      companyName: doc.issuerSnapshot?.companyName || '',
      tradeName: doc.issuerSnapshot?.tradeName || '',
      addressLines: formatAddressLines(doc.issuerSnapshot?.address),
      gstin: isGst ? doc.issuerSnapshot?.gstin || '' : '',
      pan: doc.issuerSnapshot?.pan || '',
      mobile: doc.issuerSnapshot?.mobile || '',
      email: doc.issuerSnapshot?.email || '',
      website: doc.issuerSnapshot?.website || '',
      banking: hasBanking && issuerBank ? { ...issuerBank } : null,
    },
    recipient: {
      name: doc.customerSnapshot?.name || '',
      contactPerson: doc.customerSnapshot?.contactPerson || '',
      phone: doc.customerSnapshot?.phone || '',
      email: doc.customerSnapshot?.email || '',
      gstin: doc.customerSnapshot?.gstin || '',
      pan: doc.customerSnapshot?.pan || '',
      billingAddressLines: formatAddressLines(doc.customerSnapshot?.billingAddress),
      shippingAddressLines: formatAddressLines(doc.customerSnapshot?.shippingAddress),
    },
    lines: doc.lines.map((l, idx) => ({
      index: idx + 1,
      name: l.name,
      description: l.description || '',
      hsnSacCode: l.hsnSacCode || '',
      unit: l.unit || '',
      quantity: l.quantity,
      unitRate: l.unitRate,
      enteredPriceBasis: l.enteredPriceBasis,
      discountDisplay:
        l.discountType === 'percentage' && l.discountValue
          ? `${l.discountValue}%`
          : l.discountType === 'fixed' && l.discountAmountPaise > 0
            ? formatIndianRupeesFromPaise(l.discountAmountPaise)
            : '—',
      discountAmountPaise: l.discountAmountPaise,
      taxableAmountPaise: l.taxableAmountPaise,
      gstRate: l.gstRate,
      cgstPaise: l.cgstPaise,
      sgstPaise: l.sgstPaise,
      utgstPaise: l.utgstPaise,
      igstPaise: l.igstPaise,
      totalTaxPaise: l.totalTaxPaise,
      lineTotalPaise: l.lineTotalPaise,
    })),
    totals: {
      ...doc.totals,
      grandTotalFormatted: formatIndianRupeesFromPaise(doc.totals.grandTotalPaise),
      amountInWords: amountInWordsINR(doc.totals.grandTotalPaise),
    },
    terms: doc.terms || '',
    notes: doc.notes || '',
    branding,
    templateIdentity,
  };
}
