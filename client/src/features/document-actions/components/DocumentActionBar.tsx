import React, { useEffect } from 'react';
import { Button } from '../../../components/ui/Button';
import {
  DocumentIcon,
  DownloadIcon,
  MailIcon,
  PrinterIcon,
  ShareIcon,
} from '../../../components/ui/Icons';
import type { ActionFeedbackState, DocumentActionTarget, PreparedPdfArtifact, ShareChannel } from '../types';
import { DocumentActionFeedback } from './DocumentActionFeedback';
import { DocumentShareDialog } from './DocumentShareDialog';

interface DocumentActionBarProps {
  target: DocumentActionTarget;
  canPrint: boolean;
  canDownload: boolean;
  canShare: boolean;
  isBusy: boolean;
  activeOp: 'print' | 'download' | 'prepare' | null;
  feedback: ActionFeedbackState;
  onDismissFeedback: () => void;
  onPrint: () => void;
  onDownload: () => void;
  onOpenShare: (channel: ShareChannel) => void;
  shareDialogChannel: ShareChannel | null;
  onCloseShare: () => void;
  preparedArtifact: PreparedPdfArtifact | null;
  onPreparePdf: () => Promise<PreparedPdfArtifact | null>;
  showPreview?: boolean;
  previewLabel?: string;
  onPreview?: () => void;
  /** Enable scoped Alt+P (Print) and Alt+D (Download) keyboard shortcuts. */
  enableShortcuts?: boolean;
}

function isInteractiveElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[role="dialog"]'));
}

export const DocumentActionBar: React.FC<DocumentActionBarProps> = ({
  target,
  canPrint,
  canDownload,
  canShare,
  isBusy,
  activeOp,
  feedback,
  onDismissFeedback,
  onPrint,
  onDownload,
  onOpenShare,
  shareDialogChannel,
  onCloseShare,
  preparedArtifact,
  onPreparePdf,
  showPreview = false,
  previewLabel = 'Preview PDF',
  onPreview,
  enableShortcuts = true,
}) => {
  useEffect(() => {
    if (!enableShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.shiftKey || !e.altKey) return;
      if (shareDialogChannel !== null || isBusy) return;
      if (isInteractiveElement(e.target) || isInteractiveElement(document.activeElement)) return;
      const key = e.key.toLowerCase();
      if (key === 'p' && canPrint) {
        e.preventDefault();
        onPrint();
      } else if (key === 'd' && canDownload) {
        e.preventDefault();
        onDownload();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canDownload, canPrint, enableShortcuts, isBusy, onDownload, onPrint, shareDialogChannel]);

  const hasAnyAction = showPreview || canPrint || canDownload || canShare;
  if (!hasAnyAction) return null;

  return (
    <div className="space-y-2.5">
      <div
        role="toolbar"
        aria-label="Document actions"
        className="flex flex-wrap items-center gap-2"
      >
        {showPreview && onPreview && (
          <Button size="sm" variant="primary" onClick={onPreview}>
            <DocumentIcon className="w-4 h-4" />
            {previewLabel}
          </Button>
        )}
        {canPrint && (
          <Button
            size="sm"
            variant="secondary"
            isLoading={activeOp === 'print'}
            disabled={isBusy && activeOp !== 'print'}
            onClick={onPrint}
            title="Print PDF (Alt+P)"
            aria-keyshortcuts="Alt+P"
          >
            <PrinterIcon className="w-4 h-4" />
            Print
          </Button>
        )}
        {canDownload && (
          <Button
            size="sm"
            variant="secondary"
            isLoading={activeOp === 'download'}
            disabled={isBusy && activeOp !== 'download'}
            onClick={onDownload}
            title="Download PDF (Alt+D)"
            aria-keyshortcuts="Alt+D"
          >
            <DownloadIcon className="w-4 h-4" />
            Download
          </Button>
        )}
        {canShare && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={isBusy}
              onClick={() => onOpenShare('whatsapp')}
            >
              <ShareIcon className="w-4 h-4" />
              WhatsApp
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isBusy}
              onClick={() => onOpenShare('email')}
            >
              <MailIcon className="w-4 h-4" />
              Email
            </Button>
          </>
        )}
      </div>

      <DocumentActionFeedback feedback={feedback} onDismiss={onDismissFeedback} />

      <DocumentShareDialog
        open={shareDialogChannel !== null}
        channel={shareDialogChannel}
        target={target}
        preparedArtifact={preparedArtifact}
        isPreparingPdf={activeOp === 'prepare'}
        onPreparePdf={onPreparePdf}
        onClose={onCloseShare}
      />
    </div>
  );
};
