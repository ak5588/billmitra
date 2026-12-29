import type { DeclarativeTemplateConfig } from '../../schema/templateConfigSchema';

export function createDefaultInvoiceConfig(): DeclarativeTemplateConfig {
  return {
    schemaVersion: 1,
    templateKey: 'invoice-standard',
    documentType: 'invoice',
    rendererKey: 'declarative-layout',
    rendererVersion: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsPt: { top: 28, right: 28, bottom: 36, left: 28 },
    },
    theme: {
      primaryColor: '#172554',
      secondaryColor: '#2563EB',
      accentSoftColor: '#EFF6FF',
      borderColor: '#CBD5E1',
      textColor: '#0F172A',
      mutedTextColor: '#475569',
      fontFamily: 'Roboto',
      baseFontSize: 8.5,
      headingFontSize: 16,
      tableHeaderStyle: 'filled',
      borderStyle: 'lightHorizontal',
      rowPaddingPt: 4,
    },
    branding: {
      showLogo: true,
      logoMaxWidthPt: 58,
      showSignature: true,
      showStamp: true,
      showPaymentQr: true,
      qrSizePt: 56,
    },
    columns: [
      { key: 'srNo', label: '#', widthWeight: 7, align: 'center' },
      { key: 'item', label: 'Item & Description', widthWeight: 38, align: 'left' },
      { key: 'hsnSac', label: 'HSN/SAC', widthWeight: 14, align: 'center' },
      { key: 'qty', label: 'Qty', widthWeight: 12, align: 'right' },
      { key: 'unit', label: 'Unit', widthWeight: 10, align: 'center' },
      { key: 'rate', label: 'Rate', widthWeight: 15, align: 'right' },
      { key: 'discount', label: 'Disc.', widthWeight: 12, align: 'right' },
      { key: 'taxRate', label: 'GST %', widthWeight: 12, align: 'right' },
      { key: 'taxAmount', label: 'Tax', widthWeight: 15, align: 'right' },
      { key: 'total', label: 'Total', widthWeight: 19, align: 'right' },
    ],
    sections: [
      { type: 'companyHeader', visible: true, layout: 'logo-left' },
      { type: 'documentInformation', visible: true },
      { type: 'customerDetails', visible: true },
      { type: 'itemTable', visible: true },
      { type: 'taxSummary', visible: true },
      { type: 'grandTotal', visible: true },
      { type: 'amountInWords', visible: true },
      { type: 'bankDetails', visible: true, condition: 'whenHasBankDetails' },
      { type: 'terms', visible: true, condition: 'whenHasTerms' },
      { type: 'signature', visible: true },
    ],
    showPageNumbers: true,
    footerText: 'Subject to standard commercial terms.',
  };
}

export function createDefaultIndustrialInvoiceConfig(): DeclarativeTemplateConfig {
  return {
    ...createDefaultInvoiceConfig(),
    templateKey: 'invoice-industrial-code',
    rendererKey: 'industrial-invoice',
    rendererVersion: 1,
    theme: {
      primaryColor: '#0F172A',
      secondaryColor: '#1E40AF',
      accentSoftColor: '#F1F5F9',
      borderColor: '#94A3B8',
      textColor: '#0F172A',
      mutedTextColor: '#334155',
      fontFamily: 'Roboto',
      baseFontSize: 8,
      headingFontSize: 15,
      tableHeaderStyle: 'tinted',
      borderStyle: 'fullGrid',
      rowPaddingPt: 3.5,
    },
  };
}

export function createDefaultQuotationConfig(): DeclarativeTemplateConfig {
  return {
    ...createDefaultInvoiceConfig(),
    templateKey: 'quotation-standard',
    documentType: 'quotation',
    sections: [
      { type: 'companyHeader', visible: true, layout: 'logo-left', title: 'QUOTATION' },
      { type: 'documentInformation', visible: true },
      { type: 'customerDetails', visible: true },
      { type: 'itemTable', visible: true },
      { type: 'taxSummary', visible: true },
      { type: 'grandTotal', visible: true },
      { type: 'amountInWords', visible: true },
      { type: 'terms', visible: true, condition: 'whenHasTerms' },
      { type: 'signature', visible: true },
    ],
    footerText: 'Quotation preview foundation — not a tax invoice.',
  };
}

export function createDefaultChallanConfig(): DeclarativeTemplateConfig {
  return {
    ...createDefaultInvoiceConfig(),
    templateKey: 'challan-standard',
    documentType: 'challan',
    columns: [
      { key: 'srNo', label: '#', widthWeight: 8, align: 'center' },
      { key: 'item', label: 'Goods / Job-Work Description', widthWeight: 50, align: 'left' },
      { key: 'hsnSac', label: 'HSN/SAC', widthWeight: 16, align: 'center' },
      { key: 'qty', label: 'Qty', widthWeight: 14, align: 'right' },
      { key: 'unit', label: 'Unit', widthWeight: 12, align: 'center' },
    ],
    sections: [
      { type: 'companyHeader', visible: true, layout: 'logo-left', title: 'DELIVERY CHALLAN' },
      { type: 'documentInformation', visible: true },
      { type: 'customerDetails', visible: true },
      { type: 'itemTable', visible: true },
      { type: 'terms', visible: true, condition: 'whenHasTerms' },
      { type: 'signature', visible: true },
    ],
    footerText: 'Delivery challan preview foundation — Phase 8 final fields pending.',
  };
}
