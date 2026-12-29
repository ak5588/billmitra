import type { RenderDocumentDTO, RenderLineDTO } from '../../dto/renderDocumentDto';
import type {
  DeclarativeTemplateConfig,
  PredefinedConditionKey,
  TableColumnKey,
  TemplateSectionConfig,
} from '../../schema/templateConfigSchema';
import { formatIndianRupeesFromPaise, formatPaisePlain } from '../../shared/currencyFormatter';
import { A4_WIDTH_PT, computeTableColumnWidths } from '../../shared/layoutSafety';

function shouldRenderCondition(
  condition: PredefinedConditionKey | undefined,
  dto: RenderDocumentDTO,
  config: DeclarativeTemplateConfig
): boolean {
  switch (condition ?? 'always') {
    case 'always':
      return true;
    case 'whenGst':
      return dto.documentClassification === 'gst_tax_invoice';
    case 'whenNonGst':
      return dto.documentClassification === 'non_gst_invoice';
    case 'whenHasLogo':
      return Boolean(config.branding.showLogo && dto.branding.logoDataUrl);
    case 'whenHasSignature':
      return Boolean(config.branding.showSignature && dto.branding.signatureDataUrl);
    case 'whenHasStamp':
      return Boolean(config.branding.showStamp && dto.branding.stampDataUrl);
    case 'whenHasShippingAddress':
      return dto.recipient.shippingAddressLines.length > 0;
    case 'whenHasBankDetails':
      return Boolean(dto.issuer.banking);
    case 'whenHasPaymentQr':
      return Boolean(config.branding.showPaymentQr && dto.branding.paymentQrDataUrl);
    case 'whenHasTerms':
      return Boolean(dto.terms && dto.terms.trim().length > 0);
    default:
      return false;
  }
}

function getColumnCellValue(
  key: TableColumnKey,
  line: RenderLineDTO,
  isGst: boolean
): string {
  switch (key) {
    case 'srNo':
      return String(line.index);
    case 'item':
      return line.description ? `${line.name}\n${line.description}` : line.name;
    case 'hsnSac':
      return line.hsnSacCode || '—';
    case 'qty':
      return line.quantity;
    case 'unit':
      return line.unit || '—';
    case 'rate':
      return formatPaisePlain(Math.round(Number(line.unitRate) * 100));
    case 'discount':
      return line.discountDisplay;
    case 'taxable':
      return formatPaisePlain(line.taxableAmountPaise);
    case 'taxRate':
      return isGst && line.gstRate !== null ? `${line.gstRate}%` : '—';
    case 'taxAmount':
      return isGst ? formatPaisePlain(line.totalTaxPaise) : '—';
    case 'total':
      return formatIndianRupeesFromPaise(line.lineTotalPaise);
  }
}

function safeRateCell(rateStr: string): string {
  // Format decimal rate string without binary floating-point rounding drift.
  const trimmed = rateStr.trim();
  if (/^\d+$/.test(trimmed)) return `${trimmed}.00`;
  const [i, f] = trimmed.split('.');
  return f.length === 1 ? `${i}.${f}0` : `${i}.${f}`;
}

function buildTableLayout(config: DeclarativeTemplateConfig) {
  const { borderColor, borderStyle, rowPaddingPt } = config.theme;
  if (borderStyle === 'fullGrid') {
    return {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => borderColor,
      vLineColor: () => borderColor,
      paddingTop: () => rowPaddingPt,
      paddingBottom: () => rowPaddingPt,
      paddingLeft: () => 4,
      paddingRight: () => 4,
    };
  }
  if (borderStyle === 'minimal') {
    return {
      hLineWidth: (i: number) => (i === 1 ? 1 : 0.35),
      vLineWidth: () => 0,
      hLineColor: (i: number) => (i === 1 ? config.theme.primaryColor : borderColor),
      paddingTop: () => rowPaddingPt,
      paddingBottom: () => rowPaddingPt,
      paddingLeft: () => 3,
      paddingRight: () => 3,
    };
  }
  return {
    hLineWidth: (i: number) => (i === 0 || i === 1 ? 0.75 : 0.4),
    vLineWidth: () => 0,
    hLineColor: (i: number) => (i <= 1 ? config.theme.primaryColor : borderColor),
    paddingTop: () => rowPaddingPt,
    paddingBottom: () => rowPaddingPt,
    paddingLeft: () => 4,
    paddingRight: () => 4,
  };
}

function renderSection(
  section: TemplateSectionConfig,
  dto: RenderDocumentDTO,
  config: DeclarativeTemplateConfig
): Record<string, unknown> | null {
  if (!section.visible) return null;
  if (!shouldRenderCondition(section.condition, dto, config)) return null;

  const { primaryColor, secondaryColor, accentSoftColor, borderColor, mutedTextColor, headingFontSize, tableHeaderStyle } = config.theme;
  const isGst = dto.documentClassification === 'gst_tax_invoice';
  const showTaxBreakdown =
    isGst || (dto.documentClassification === 'quotation' && dto.placeOfSupply !== null);

  switch (section.type) {
    case 'companyHeader': {
      const showLogo = config.branding.showLogo && Boolean(dto.branding.logoDataUrl);
      const logoBlock = showLogo
        ? {
            image: dto.branding.logoDataUrl,
            fit: [config.branding.logoMaxWidthPt, 56],
            width: config.branding.logoMaxWidthPt,
          }
        : null;

      const textStack = [
        {
          text: dto.issuer.companyName || 'Company Name',
          fontSize: headingFontSize,
          bold: true,
          color: primaryColor,
        },
        ...(dto.issuer.tradeName
          ? [{ text: dto.issuer.tradeName, fontSize: config.theme.baseFontSize, color: mutedTextColor }]
          : []),
        ...(dto.issuer.addressLines.length > 0
          ? [{ text: dto.issuer.addressLines.join(', '), fontSize: config.theme.baseFontSize - 0.5, color: mutedTextColor, margin: [0, 2, 0, 0] }]
          : []),
        {
          text: [
            dto.issuer.mobile ? `Tel: ${dto.issuer.mobile}` : '',
            dto.issuer.email ? `Email: ${dto.issuer.email}` : '',
            showTaxBreakdown && dto.issuer.gstin ? `GSTIN: ${dto.issuer.gstin}` : '',
          ]
            .filter(Boolean)
            .join('  •  '),
          fontSize: config.theme.baseFontSize - 0.5,
          color: mutedTextColor,
          margin: [0, 2, 0, 0],
        },
      ];

      const docTitleBlock = {
        stack: [
          {
            text: section.title || dto.documentTitle,
            fontSize: headingFontSize - 2,
            bold: true,
            color: secondaryColor,
            alignment: 'right',
          },
          {
            text: dto.documentNumber,
            fontSize: config.theme.baseFontSize + 0.5,
            bold: true,
            alignment: 'right',
            margin: [0, 2, 0, 0],
          },
        ],
        width: 142,
      };

      const layoutMode = section.layout ?? 'logo-left';
      const columns =
        layoutMode === 'logo-right'
          ? [
              { stack: textStack, width: '*' },
              ...(logoBlock ? [logoBlock] : []),
            ]
          : layoutMode === 'logo-top'
            ? [
                {
                  stack: [...(logoBlock ? [logoBlock] : []), ...textStack],
                  width: '*',
                },
                docTitleBlock,
              ]
            : [
                ...(logoBlock ? [logoBlock] : []),
                { stack: textStack, width: '*' },
                docTitleBlock,
              ];

      const headerRuleWidth =
        A4_WIDTH_PT - config.page.marginsPt.left - config.page.marginsPt.right;
      return {
        stack: [
          { columns, columnGap: 10, margin: [0, 0, 0, 8] },
          {
            canvas: [
              {
                type: 'line',
                x1: 0,
                y1: 0,
                x2: headerRuleWidth,
                y2: 0,
                lineWidth: 1.5,
                lineColor: primaryColor,
              },
            ],
            margin: [0, 0, 0, 8],
          },
        ],
      };
    }

    case 'documentInformation': {
      const cells = [
        [
          { text: `${dto.documentType === 'challan' ? 'Challan' : dto.documentType === 'quotation' ? 'Quote' : 'Invoice'} No:`, bold: true, color: mutedTextColor },
          { text: dto.documentNumber, bold: true },
          { text: 'Date:', bold: true, color: mutedTextColor },
          { text: dto.documentDate || '—' },
        ],
      ];
      if (isGst && dto.placeOfSupply) {
        cells.push([
          { text: 'Place of Supply:', bold: true, color: mutedTextColor },
          { text: `${dto.placeOfSupply.name} (${dto.placeOfSupply.code})`, bold: false },
          { text: 'Supply Type:', bold: true, color: mutedTextColor },
          {
            text:
              dto.supplyKind === 'inter_state_igst'
                ? 'Inter-State (IGST)'
                : dto.supplyKind === 'intra_state_utgst'
                  ? 'Intra-State (CGST + UTGST)'
                  : 'Intra-State (CGST + SGST)',
          },
        ]);
      } else if (dto.typeMeta?.validityDays || dto.typeMeta?.movementPurpose) {
        cells.push([
          {
            text: dto.typeMeta?.validityDays ? 'Validity:' : 'Purpose:',
            bold: true,
            color: mutedTextColor,
          },
          { text: dto.typeMeta?.validityDays || dto.typeMeta?.movementPurpose || '—', bold: false },
          { text: 'Reference:', bold: true, color: mutedTextColor },
          { text: dto.typeMeta?.referenceNumber || '—' },
        ]);
      }

      return {
        table: {
          widths: [85, '*', 85, '*'],
          body: cells,
        },
        layout: {
          hLineWidth: () => 0.4,
          vLineWidth: () => 0.4,
          hLineColor: () => borderColor,
          vLineColor: () => borderColor,
          fillColor: () => accentSoftColor,
          paddingTop: () => 3,
          paddingBottom: () => 3,
          paddingLeft: () => 6,
          paddingRight: () => 6,
        },
        margin: [0, 0, 0, 8],
      };
    }

    case 'customerDetails': {
      const billTitle =
        dto.documentType === 'challan' ? 'Consignee / Deliver To' : 'Bill To';
      const billStack = [
        { text: billTitle, bold: true, color: primaryColor, fontSize: config.theme.baseFontSize - 0.5 },
        { text: dto.recipient.name || '—', bold: true, margin: [0, 2, 0, 0] },
        ...(dto.recipient.contactPerson ? [{ text: `Attn: ${dto.recipient.contactPerson}` }] : []),
        ...(dto.recipient.billingAddressLines.length > 0
          ? [{ text: dto.recipient.billingAddressLines.join(', '), color: mutedTextColor }]
          : []),
        ...(dto.recipient.phone ? [{ text: `Tel: ${dto.recipient.phone}`, color: mutedTextColor }] : []),
        ...(dto.recipient.gstin ? [{ text: `GSTIN: ${dto.recipient.gstin}`, bold: true }] : []),
      ];

      const hasShip = dto.recipient.shippingAddressLines.length > 0;
      const shipStack = hasShip
        ? [
            { text: 'Ship To', bold: true, color: primaryColor, fontSize: config.theme.baseFontSize - 0.5 },
            { text: dto.recipient.shippingAddressLines.join(', '), color: mutedTextColor, margin: [0, 2, 0, 0] },
          ]
        : null;

      return {
        columns: [
          { stack: billStack, width: hasShip ? '55%' : '100%' },
          ...(shipStack ? [{ stack: shipStack, width: '45%' }] : []),
        ],
        columnGap: 14,
        margin: [0, 0, 0, 10],
      };
    }

    case 'itemTable': {
      const cols = config.columns.filter((c) => {
        if (!showTaxBreakdown && (c.key === 'taxRate' || c.key === 'taxAmount' || c.key === 'taxable')) {
          return false;
        }
        return true;
      });
      const printableWidthPt =
        A4_WIDTH_PT - config.page.marginsPt.left - config.page.marginsPt.right;
      const layoutCheck = computeTableColumnWidths(cols, printableWidthPt);
      const widths = layoutCheck.widths;

      const headerRow = cols.map((c) => ({
        text: c.label,
        bold: true,
        alignment: c.align,
        noWrap: c.key !== 'item',
        color: tableHeaderStyle === 'filled' ? '#FFFFFF' : primaryColor,
        fillColor:
          tableHeaderStyle === 'filled'
            ? primaryColor
            : tableHeaderStyle === 'tinted'
              ? accentSoftColor
              : undefined,
      }));

      const dataRows = dto.lines.map((line) =>
        cols.map((c, colIdx) => {
          const cellText =
            c.key === 'rate'
              ? safeRateCell(line.unitRate)
              : getColumnCellValue(c.key, line, showTaxBreakdown);
          const colW = widths[colIdx];
          const maxCharsNoWrap =
            typeof colW === 'number'
              ? Math.floor((colW - 8) / (config.theme.baseFontSize * 0.55))
              : 0;
          const canNoWrap =
            c.key !== 'item' &&
            c.key !== 'unit' &&
            c.key !== 'hsnSac' &&
            typeof colW === 'number' &&
            cellText.length <= maxCharsNoWrap;
          return {
            text: cellText,
            alignment: c.align,
            noWrap: canNoWrap,
          };
        })
      );

      return {
        table: {
          headerRows: 1,
          widths,
          dontBreakRows: true,
          body: [headerRow, ...dataRows],
        },
        layout: buildTableLayout(config),
        margin: [0, 0, 0, 10],
      };
    }

    case 'taxSummary': {
      const summaryRows: Array<Array<Record<string, unknown>>> = [];
      if (dto.totals.discountAmountPaise > 0) {
        summaryRows.push([
          { text: 'Total Discount', color: mutedTextColor },
          { text: `- ${formatIndianRupeesFromPaise(dto.totals.discountAmountPaise)}`, alignment: 'right' },
        ]);
      }
      if (showTaxBreakdown) {
        summaryRows.push([
          { text: 'Taxable Value', color: mutedTextColor },
          { text: formatIndianRupeesFromPaise(dto.totals.taxableAmountPaise), alignment: 'right' },
        ]);
        if (dto.totals.cgstPaise > 0) {
          summaryRows.push([
            { text: 'CGST', color: mutedTextColor },
            { text: formatIndianRupeesFromPaise(dto.totals.cgstPaise), alignment: 'right' },
          ]);
        }
        if (dto.totals.sgstPaise > 0) {
          summaryRows.push([
            { text: 'SGST', color: mutedTextColor },
            { text: formatIndianRupeesFromPaise(dto.totals.sgstPaise), alignment: 'right' },
          ]);
        }
        if (dto.totals.utgstPaise > 0) {
          summaryRows.push([
            { text: 'UTGST', color: mutedTextColor },
            { text: formatIndianRupeesFromPaise(dto.totals.utgstPaise), alignment: 'right' },
          ]);
        }
        if (dto.totals.igstPaise > 0) {
          summaryRows.push([
            { text: 'IGST', color: mutedTextColor },
            { text: formatIndianRupeesFromPaise(dto.totals.igstPaise), alignment: 'right' },
          ]);
        }
        summaryRows.push([
          { text: 'Total GST', bold: true },
          { text: formatIndianRupeesFromPaise(dto.totals.totalTaxPaise), bold: true, alignment: 'right' },
        ]);
      } else {
        summaryRows.push([
          { text: 'Subtotal (Non-GST)', color: mutedTextColor },
          { text: formatIndianRupeesFromPaise(dto.totals.nonTaxableAmountPaise), alignment: 'right' },
        ]);
      }

      if (summaryRows.length === 0) return null;

      return {
        columns: [
          { text: '', width: '*' },
          {
            width: 215,
            table: {
              widths: ['*', 95],
              body: summaryRows,
            },
            layout: {
              hLineWidth: () => 0.35,
              vLineWidth: () => 0,
              hLineColor: () => borderColor,
              paddingTop: () => 3,
              paddingBottom: () => 3,
            },
          },
        ],
        unbreakable: true,
        margin: [0, 0, 0, 4],
      };
    }

    case 'grandTotal': {
      return {
        columns: [
          { text: '', width: '*' },
          {
            width: 215,
            table: {
              widths: ['*', 105],
              body: [
                [
                  { text: 'GRAND TOTAL', bold: true, fontSize: config.theme.baseFontSize + 1.5, color: '#FFFFFF', fillColor: primaryColor },
                  { text: dto.totals.grandTotalFormatted, bold: true, fontSize: config.theme.baseFontSize + 1.5, color: '#FFFFFF', fillColor: primaryColor, alignment: 'right' },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0,
              vLineWidth: () => 0,
              paddingTop: () => 5,
              paddingBottom: () => 5,
              paddingLeft: () => 6,
              paddingRight: () => 6,
            },
          },
        ],
        unbreakable: true,
        margin: [0, 0, 0, 8],
      };
    }

    case 'amountInWords': {
      return {
        text: [
          { text: 'Amount in Words: ', bold: true, color: mutedTextColor },
          { text: dto.totals.amountInWords, bold: true },
        ],
        margin: [0, 0, 0, 8],
      };
    }

    case 'bankDetails': {
      if (!dto.issuer.banking) return null;
      const b = dto.issuer.banking;
      const qrEnabled = config.branding.showPaymentQr && Boolean(dto.branding.paymentQrDataUrl);
      return {
        unbreakable: true,
        columns: [
          {
            width: '*',
            stack: [
              { text: section.title || 'Bank Details', bold: true, color: primaryColor, margin: [0, 0, 0, 2] },
              ...(b.bankName ? [{ text: `Bank: ${b.bankName}` }] : []),
              ...(b.accountHolderName ? [{ text: `A/C Name: ${b.accountHolderName}` }] : []),
              ...(b.accountNumber ? [{ text: `A/C No: ${b.accountNumber}` }] : []),
              ...(b.ifsc ? [{ text: `IFSC: ${b.ifsc}` }] : []),
              ...(b.upiId ? [{ text: `UPI: ${b.upiId}` }] : []),
            ],
          },
          ...(qrEnabled
            ? [
                {
                  width: config.branding.qrSizePt + 8,
                  stack: [
                    { image: dto.branding.paymentQrDataUrl, width: config.branding.qrSizePt },
                    { text: 'Scan to Pay', fontSize: 6.5, alignment: 'center', color: mutedTextColor },
                  ],
                },
              ]
            : []),
        ],
        margin: [0, 4, 0, 8],
      };
    }

    case 'terms': {
      if (!dto.terms) return null;
      return {
        unbreakable: true,
        stack: [
          { text: section.title || 'Terms & Conditions', bold: true, color: primaryColor, margin: [0, 0, 0, 2] },
          { text: dto.terms, color: mutedTextColor },
        ],
        margin: [0, 2, 0, 8],
      };
    }

    case 'signature': {
      const showSig = config.branding.showSignature && Boolean(dto.branding.signatureDataUrl);
      const showStamp = config.branding.showStamp && Boolean(dto.branding.stampDataUrl);
      return {
        unbreakable: true,
        columns: [
          { text: dto.notes ? `Notes: ${dto.notes}` : '', width: '*', color: mutedTextColor },
          {
            width: 190,
            stack: [
              { text: `For ${dto.issuer.companyName || 'Authorized Signatory'}`, bold: true, alignment: 'right' },
              {
                columns: [
                  ...(showStamp ? [{ image: dto.branding.stampDataUrl, width: 48, alignment: 'right' }] : []),
                  ...(showSig ? [{ image: dto.branding.signatureDataUrl, width: 92, alignment: 'right' }] : []),
                ],
                columnGap: 6,
                margin: [0, 6, 0, 4],
              },
              { text: 'Authorized Signatory', alignment: 'right', color: mutedTextColor, fontSize: config.theme.baseFontSize - 0.5 },
            ],
          },
        ],
        margin: [0, 10, 0, 4],
      };
    }

    case 'footer':
      return null; // Handled natively in pdfmake footer() callback.
  }
}

export function buildDeclarativePdfDefinition(
  dto: RenderDocumentDTO,
  config: DeclarativeTemplateConfig
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [];

  for (const section of config.sections) {
    const rendered = renderSection(section, dto, config);
    if (rendered) {
      content.push(rendered);
    }
  }

  const { top, right, bottom, left } = config.page.marginsPt;
  const effectiveTop = dto.isSyntheticPreview ? Math.max(top, 42) : top;

  const syntheticBannerBlock = dto.isSyntheticPreview
    ? {
        table: {
          widths: ['*'],
          body: [
            [
              {
                text:
                  dto.previewBannerText ||
                  'SYNTHETIC TEMPLATE PREVIEW — NOT AN ISSUED DOCUMENT',
                bold: true,
                fontSize: 7.5,
                color: '#92400E',
                fillColor: '#FEF3C7',
                alignment: 'center',
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#D97706',
          vLineColor: () => '#D97706',
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
        margin: [left, 14, right, 0],
      }
    : null;

  return {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [left, effectiveTop, right, bottom],
    defaultStyle: {
      font: config.theme.fontFamily,
      fontSize: config.theme.baseFontSize,
      color: config.theme.textColor,
      lineHeight: 1.22,
    },
    ...(syntheticBannerBlock ? { header: () => syntheticBannerBlock } : {}),
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: config.footerText || (dto.isSyntheticPreview ? 'Synthetic sample generated by BillMitra' : ''),
          fontSize: 7.5,
          color: config.theme.mutedTextColor,
          alignment: 'left',
          width: '*',
        },
        ...(config.showPageNumbers
          ? [
              {
                text: `Page ${currentPage} of ${pageCount}`,
                fontSize: 7.5,
                color: config.theme.mutedTextColor,
                alignment: 'right',
                width: 80,
              },
            ]
          : []),
      ],
      margin: [left, 8, right, 0],
    }),
    content,
  };
}
