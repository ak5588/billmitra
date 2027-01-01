import React from 'react';
import { Link } from 'react-router-dom';
import { DocumentActionMenu, type ShareChannel } from '../../document-actions';
import { getEditorPathForType, type DocumentHistoryItemDTO } from '../types';

interface DocumentHistoryActionsProps {
  item: DocumentHistoryItemDTO;
  listSearch: string;
  isBusy: boolean;
  onDuplicate: (item: DocumentHistoryItemDTO) => void;
  onDelete: (item: DocumentHistoryItemDTO) => void;
  onPrint?: (item: DocumentHistoryItemDTO) => void;
  onDownload?: (item: DocumentHistoryItemDTO) => void;
  onShare?: (item: DocumentHistoryItemDTO, channel: ShareChannel) => void;
}

export const DocumentHistoryActions: React.FC<DocumentHistoryActionsProps> = ({
  item,
  listSearch,
  isBusy,
  onDuplicate,
  onDelete,
  onPrint,
  onDownload,
  onShare,
}) => {
  const { actions } = item;
  const linkState = listSearch ? { fromHistorySearch: listSearch } : undefined;
  const previewPath =
    actions.previewHistorical || actions.previewDraft
      ? `/documents/history/${item.id}/preview?type=${item.type}`
      : null;

  const baseAllowed = item.status === 'issued' || item.status === 'draft';
  const canPrint = Boolean(onPrint && (actions.print ?? baseAllowed));
  const canDownload = Boolean(onDownload && (actions.download ?? baseAllowed));
  const canShare = Boolean(onShare && (actions.share ?? baseAllowed));

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
      {actions.view && (
        <Link
          to={`/documents/history/${item.id}?type=${item.type}`}
          state={linkState}
          className="text-[var(--bm-primary)] hover:underline"
        >
          View
        </Link>
      )}
      {actions.edit && (
        <Link
          to={getEditorPathForType(item.type, item.id)}
          className="text-[var(--bm-text-secondary)] hover:underline"
        >
          Edit
        </Link>
      )}
      {previewPath && (
        <Link
          to={previewPath}
          state={linkState}
          className="text-[var(--bm-text-secondary)] hover:underline"
        >
          Preview
        </Link>
      )}
      {actions.duplicate && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDuplicate(item)}
          className="text-[var(--bm-text-secondary)] hover:underline disabled:opacity-50 cursor-pointer"
        >
          Duplicate
        </button>
      )}
      {actions.delete && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDelete(item)}
          className="text-[var(--bm-danger-text)] hover:underline disabled:opacity-50 cursor-pointer"
        >
          Delete
        </button>
      )}
      {(canPrint || canDownload || canShare) && (
        <DocumentActionMenu
          canPrint={canPrint}
          canDownload={canDownload}
          canShare={canShare}
          disabled={isBusy}
          label={`More PDF and share actions for ${item.documentNumber || item.customerName || item.type}`}
          onPrint={() => onPrint?.(item)}
          onDownload={() => onDownload?.(item)}
          onShare={(ch) => onShare?.(item, ch)}
        />
      )}
    </div>
  );
};
