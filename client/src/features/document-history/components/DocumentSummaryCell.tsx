import React from 'react';
import { formatPaiseINR } from '../../invoice-drafts/types';
import { formatChallanPurpose, type DocumentHistoryItemDTO } from '../types';

export function getDocumentSummary(item: DocumentHistoryItemDTO): {
  primary: string;
  secondary: string;
} {
  if (item.type === 'challan') {
    const cm = item.challanMeta;
    const purpose = cm ? formatChallanPurpose(cm.movementPurpose, cm.movementPurposeCustom) : '—';
    const lineLabel = `${item.lineCount} ${item.lineCount === 1 ? 'line' : 'lines'}`;
    if (!cm || cm.valuationStatus === 'none' || cm.totalDeclaredValuePaise === null) {
      return {
        primary: 'Quantity Only',
        secondary: purpose !== '—' ? `${purpose} • ${lineLabel}` : lineLabel,
      };
    }
    if (cm.valuationStatus === 'complete') {
      return {
        primary: formatPaiseINR(cm.totalDeclaredValuePaise),
        secondary: `Total Declared Value`,
      };
    }
    return {
      primary: formatPaiseINR(cm.totalDeclaredValuePaise),
      secondary: `Valued subtotal (${cm.valuedLineCount}/${cm.valuedLineCount + cm.unvaluedLineCount})`,
    };
  }

  if (item.type === 'quotation') {
    return {
      primary: formatPaiseINR(item.grandTotalPaise ?? 0),
      secondary: item.taxMode === 'gst' ? 'Est. total (GST)' : 'Est. total (Non-GST)',
    };
  }

  return {
    primary: formatPaiseINR(item.grandTotalPaise ?? 0),
    secondary:
      item.status === 'issued'
        ? item.taxMode === 'gst'
          ? 'Issued (GST)'
          : 'Issued (Non-GST)'
        : item.taxMode === 'gst'
          ? 'Draft total (GST)'
          : 'Draft total (Non-GST)',
  };
}

export const DocumentSummaryCell: React.FC<{ item: DocumentHistoryItemDTO }> = ({ item }) => {
  const s = getDocumentSummary(item);
  return (
    <div className="text-right">
      <p className="font-mono font-semibold text-[var(--bm-text)] whitespace-nowrap">{s.primary}</p>
      <p className="text-[11px] text-[var(--bm-text-muted)] whitespace-nowrap">{s.secondary}</p>
    </div>
  );
};
