import React from 'react';
import type { ShareChannel } from '../../document-actions';
import type { DocumentHistoryItemDTO, HistoryDateField } from '../types';
import { DocumentLifecycleBadge, DocumentTypeBadge } from './DocumentBadges';
import { getDocumentSummary } from './DocumentSummaryCell';
import { DocumentHistoryActions } from './DocumentHistoryActions';

interface DocumentHistoryCardProps {
  item: DocumentHistoryItemDTO;
  dateField: HistoryDateField;
  listSearch: string;
  isBusy: boolean;
  onDuplicate: (item: DocumentHistoryItemDTO) => void;
  onDelete: (item: DocumentHistoryItemDTO) => void;
  onPrint: (item: DocumentHistoryItemDTO) => void;
  onDownload: (item: DocumentHistoryItemDTO) => void;
  onShare: (item: DocumentHistoryItemDTO, channel: ShareChannel) => void;
}

export const DocumentHistoryCard: React.FC<DocumentHistoryCardProps> = ({
  item,
  dateField,
  listSearch,
  isBusy,
  onDuplicate,
  onDelete,
  onPrint,
  onDownload,
  onShare,
}) => {
  const summary = getDocumentSummary(item);
  const docLabel =
    item.status === 'issued' && item.documentNumber
      ? item.documentNumber
      : item.status === 'issuance_pending'
        ? 'Pending Issuance'
        : 'Draft (Unnumbered)';
  const dateText =
    dateField === 'documentDate' && item.documentDate
      ? item.documentDate
      : dateField === 'createdAt'
        ? new Date(item.createdAt).toLocaleDateString('en-IN')
        : new Date(item.updatedAt).toLocaleDateString('en-IN');

  return (
    <li className="p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <DocumentTypeBadge type={item.type} />
            <DocumentLifecycleBadge status={item.status} />
          </div>
          <p className="font-semibold text-sm text-[var(--bm-text)] truncate">
            {item.customerName || 'Unspecified party'}
          </p>
          <p className="text-xs text-[var(--bm-text-muted)] truncate">
            {docLabel} • {dateText}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono font-semibold text-sm text-[var(--bm-text)]">{summary.primary}</p>
          <p className="text-[11px] text-[var(--bm-text-muted)]">{summary.secondary}</p>
        </div>
      </div>

      <DocumentHistoryActions
        item={item}
        listSearch={listSearch}
        isBusy={isBusy}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onPrint={onPrint}
        onDownload={onDownload}
        onShare={onShare}
      />
    </li>
  );
};
