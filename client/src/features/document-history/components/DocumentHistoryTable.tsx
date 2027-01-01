import React from 'react';
import type { ShareChannel } from '../../document-actions';
import type { DocumentHistoryItemDTO, HistoryDateField } from '../types';
import { DocumentLifecycleBadge, DocumentTypeBadge } from './DocumentBadges';
import { DocumentSummaryCell } from './DocumentSummaryCell';
import { DocumentHistoryActions } from './DocumentHistoryActions';

interface DocumentHistoryTableProps {
  items: DocumentHistoryItemDTO[];
  dateField: HistoryDateField;
  listSearch: string;
  busyId: string | null;
  onDuplicate: (item: DocumentHistoryItemDTO) => void;
  onDelete: (item: DocumentHistoryItemDTO) => void;
  onPrint: (item: DocumentHistoryItemDTO) => void;
  onDownload: (item: DocumentHistoryItemDTO) => void;
  onShare: (item: DocumentHistoryItemDTO, channel: ShareChannel) => void;
}

export const DocumentHistoryTable: React.FC<DocumentHistoryTableProps> = ({
  items,
  dateField,
  listSearch,
  busyId,
  onDuplicate,
  onDelete,
  onPrint,
  onDownload,
  onShare,
}) => (
  <div className="hidden md:block overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
        <tr>
          <th className="px-4 py-3">Document</th>
          <th className="px-4 py-3">Type</th>
          <th className="px-4 py-3">Customer / Recipient</th>
          <th className="px-4 py-3">
            {dateField === 'documentDate'
              ? 'Issued Date'
              : dateField === 'createdAt'
                ? 'Created'
                : 'Updated'}
          </th>
          <th className="px-4 py-3">Status</th>
          <th className="px-4 py-3 text-right">Amount / Value</th>
          <th className="px-4 py-3 text-right">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--bm-border)]">
        {items.map((item) => {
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
            <tr key={item.id} className="hover:bg-[var(--bm-surface-muted)]/50">
              <td className="px-4 py-3">
                <p
                  className={`font-medium ${
                    item.status === 'issued' && item.documentNumber
                      ? 'font-mono text-[var(--bm-text)]'
                      : 'text-[var(--bm-text-secondary)] italic'
                  }`}
                >
                  {docLabel}
                </p>
                {item.type === 'quotation' && item.quotationMeta?.validityDate && (
                  <p className="text-[11px] text-[var(--bm-text-muted)]">
                    Valid till {item.quotationMeta.validityDate}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                <DocumentTypeBadge type={item.type} />
              </td>
              <td className="px-4 py-3">
                <p className="font-medium text-[var(--bm-text)] truncate max-w-[240px]">
                  {item.customerName || 'Unspecified party'}
                </p>
                <p className="text-[11px] text-[var(--bm-text-muted)]">
                  {item.lineCount} {item.lineCount === 1 ? 'item' : 'items'}
                </p>
              </td>
              <td className="px-4 py-3 text-xs text-[var(--bm-text-secondary)] whitespace-nowrap">
                <p>{dateText}</p>
                {item.status === 'issued' && item.financialYear && (
                  <p className="text-[11px] text-[var(--bm-text-muted)]">FY {item.financialYear}</p>
                )}
              </td>
              <td className="px-4 py-3">
                <DocumentLifecycleBadge status={item.status} />
              </td>
              <td className="px-4 py-3">
                <DocumentSummaryCell item={item} />
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end">
                  <DocumentHistoryActions
                    item={item}
                    listSearch={listSearch}
                    isBusy={busyId === item.id}
                    onDuplicate={onDuplicate}
                    onDelete={onDelete}
                    onPrint={onPrint}
                    onDownload={onDownload}
                    onShare={onShare}
                  />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
