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
    isGst || (dto.documentClassification === 'quotation' && dto.supplyKind !== null);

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
      } else if (dto.documentType === 'quotation') {
        if (dto.typeMeta?.validityDate || dto.typeMeta?.validityDays || dto.typeMeta?.referenceNumber) {
          cells.push([
            { text: 'Validity:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.validityDate || dto.typeMeta?.validityDays || '—', bold: false },
            { text: 'Reference:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.referenceNumber || '—' },
          ]);
        }
        if (dto.typeMeta?.deliveryLeadTime) {
          cells.push([
            { text: 'Lead Time:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta.deliveryLeadTime, bold: false },
            { text: '', bold: false, color: mutedTextColor },
            { text: '' },
          ]);
        }
      } else if (dto.documentType === 'challan') {
        if (dto.typeMeta?.movementPurpose || dto.typeMeta?.referenceNumber) {
          cells.push([
            { text: 'Purpose:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.movementPurpose || '—', bold: false },
            { text: 'Reference:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.referenceNumber || '—' },
          ]);
        }
        if (dto.typeMeta?.dispatchDate || dto.typeMeta?.vehicleNumber) {
          cells.push([
            { text: 'Dispatch Date:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.dispatchDate || '—', bold: false },
            { text: 'Vehicle No:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.vehicleNumber || '—' },
          ]);
        }
        if (dto.typeMeta?.transporterName || dto.typeMeta?.transportReference) {
          cells.push([
            { text: 'Transporter:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.transporterName || '—', bold: false },
            { text: 'Transport Ref:', bold: true, color: mutedTextColor },
            { text: dto.typeMeta?.transportReference || '—' },
          ]);
        }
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
      const challanVal = dto.documentType === 'challan' ? dto.typeMeta?.challanValuation : undefined;
      const showChallanDeclared = Boolean(challanVal && challanVal.status !== 'none');

      const cols = config.columns.filter((c) => {
        if (dto.documentType === 'challan') {
          if (c.key === 'taxRate' || c.key === 'taxAmount' || c.key === 'taxable' || c.key === 'discount') {
            return false;
          }
          if (!showChallanDeclared && (c.key === 'rate' || c.key === 'total')) {
            return false;
          }
        }
        if (!showTaxBreakdown && (c.key === 'taxRate' || c.key === 'taxAmount' || c.key === 'taxable')) {
          return false;
        }
        return true;
      });
      // For valued challans, ensure declared unit & line value columns appear cleanly even if template omitted rate/total.
      const effectiveCols = [...cols];
      if (showChallanDeclared) {
        if (!effectiveCols.some((c) => c.key === 'rate')) {
          effectiveCols.push({ key: 'rate', label: 'Declared Unit', widthWeight: 16, align: 'right' });
        }
        if (!effectiveCols.some((c) => c.key === 'total')) {
          effectiveCols.push({ key: 'total', label: 'Declared Value', widthWeight: 18, align: 'right' });
        }
      }
      const printableWidthPt =
        A4_WIDTH_PT - config.page.marginsPt.left - config.page.marginsPt.right;
      const layoutCheck = computeTableColumnWidths(effectiveCols, printableWidthPt);
      const widths = layoutCheck.widths;

      const headerRow = effectiveCols.map((c) => ({
        text:
          showChallanDeclared && c.key === 'rate'
            ? 'Decl. Unit Val'
            : showChallanDeclared && c.key === 'total'
              ? 'Decl. Line Val'
              : c.label,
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
        effectiveCols.map((c, colIdx) => {
          let cellText: string;
          if (dto.documentType === 'challan' && c.key === 'rate') {
            cellText =
              line.declaredUnitValue !== null && line.declaredUnitValue !== undefined
                ? safeRateCell(line.declaredUnitValue)
                : '—';
          } else if (dto.documentType === 'challan' && c.key === 'total') {
            cellText =
              line.declaredLineValuePaise !== null && line.declaredLineValuePaise !== undefined
                ? formatIndianRupeesFromPaise(line.declaredLineValuePaise)
                : 'Not declared';
          } else {
            cellText =
              c.key === 'rate'
                ? safeRateCell(line.unitRate)
                : getColumnCellValue(c.key, line, showTaxBreakdown);
          }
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

      const tableBlock = {
        table: {
          headerRows: 1,
          widths,
          dontBreakRows: true,
          body: [headerRow, ...dataRows],
        },
        layout: buildTableLayout(config),
        margin: [0, 0, 0, showChallanDeclared ? 6 : 10],
      };

      if (showChallanDeclared && challanVal && challanVal.totalDeclaredValuePaise !== null) {
        const isPartial = challanVal.status === 'partial';
        return {
          stack: [
            tableBlock,
            {
              columnGap: 12,
              columns: [
                {
                  text: isPartial
                    ? `Note: ${challanVal.unvaluedLineCount} of ${challanVal.valuedLineCount + challanVal.unvaluedLineCount} line(s) have no declared value. Not a GST invoice or complete goods total.`
                    : 'Declared valuation is operational document information only — not a tax invoice.',
                  fontSize: 7.5,
                  color: mutedTextColor,
                  width: '*',
                },
                {
                  width: 245,
                  table: {
                    widths: ['*', 95],
                    body: [
                      [
                        {
                          text: isPartial
                            ? `Valued Lines Subtotal (${challanVal.valuedLineCount}/${challanVal.valuedLineCount + challanVal.unvaluedLineCount})`
                            : 'Total Declared Value',
                          bold: true,
                          color: primaryColor,
                          fillColor: accentSoftColor,
                        },
                        {
                          text: formatIndianRupeesFromPaise(challanVal.totalDeclaredValuePaise),
                          bold: true,
                          color: primaryColor,
                          fillColor: accentSoftColor,
                          alignment: 'right',
                        },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.5,
                    vLineWidth: () => 0.5,
                    hLineColor: () => primaryColor,
                    vLineColor: () => primaryColor,
                    paddingTop: () => 4,
                    paddingBottom: () => 4,
                    paddingLeft: () => 6,
                    paddingRight: () => 6,
                  },
                },
              ],
              unbreakable: true,
              margin: [0, 0, 0, 10],
            },
          ],
        };
      }

      return tableBlock;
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
      const totalLabel = dto.documentType === 'quotation' ? 'ESTIMATED TOTAL' : 'GRAND TOTAL';
      return {
        columns: [
          { text: '', width: '*' },
          {
            width: 215,
            table: {
              widths: ['*', 105],
              body: [
                [
                  { text: totalLabel, bold: true, fontSize: config.theme.baseFontSize + 1.5, color: '#FFFFFF', fillColor: primaryColor },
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
  const hasBanner = Boolean(dto.isSyntheticPreview || dto.isDraftPreview || dto.isSandboxTest);
  const effectiveTop = hasBanner ? Math.max(top, 42) : top;

  const sandboxLabel = dto.sandboxBannerText || 'TEST DOCUMENT — NOT FOR BUSINESS USE';
  const bannerConfig = dto.isSyntheticPreview
    ? {
        text:
          dto.previewBannerText ||
          'SYNTHETIC TEMPLATE PREVIEW — NOT AN ISSUED DOCUMENT',
        textColor: '#92400E',
        fillColor: '#FEF3C7',
        borderColor: '#D97706',
      }
    : dto.isSandboxTest
      ? {
          text: dto.isDraftPreview
            ? `${sandboxLabel}  •  ${dto.draftBannerText || 'DRAFT — NOT ISSUED'}`
            : sandboxLabel,
          textColor: '#991B1B',
          fillColor: '#FEE2E2',
          borderColor: '#DC2626',
        }
      : dto.isDraftPreview
        ? {
            text: dto.draftBannerText || 'DRAFT — NOT ISSUED',
            textColor: '#1E3A8A',
            fillColor: '#DBEAFE',
            borderColor: '#2563EB',
          }
        : null;

  const headerBannerBlock = bannerConfig
    ? {
        table: {
          widths: ['*'],
          body: [
            [
              {
                text: bannerConfig.text,
                bold: true,
                fontSize: 7.5,
                color: bannerConfig.textColor,
                fillColor: bannerConfig.fillColor,
                alignment: 'center',
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => bannerConfig.borderColor,
          vLineColor: () => bannerConfig.borderColor,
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
    ...(headerBannerBlock ? { header: () => headerBannerBlock } : {}),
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
