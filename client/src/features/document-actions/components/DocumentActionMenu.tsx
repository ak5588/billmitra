import React, { useEffect, useRef, useState } from 'react';
import {
  DownloadIcon,
  MailIcon,
  MoreVerticalIcon,
  PrinterIcon,
  ShareIcon,
} from '../../../components/ui/Icons';
import type { ShareChannel } from '../types';

interface DocumentActionMenuProps {
  canPrint: boolean;
  canDownload: boolean;
  canShare: boolean;
  disabled?: boolean;
  label?: string;
  onPrint: () => void;
  onDownload: () => void;
  onShare: (channel: ShareChannel) => void;
}

export const DocumentActionMenu: React.FC<DocumentActionMenuProps> = ({
  canPrint,
  canDownload,
  canShare,
  disabled = false,
  label = 'More PDF and share actions',
  onPrint,
  onDownload,
  onShare,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!canPrint && !canDownload && !canShare) return null;

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title="Print, Download PDF, WhatsApp & Email"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center justify-center rounded-md p-1.5 text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)] cursor-pointer disabled:opacity-50"
      >
        <MoreVerticalIcon className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1 w-44 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] shadow-lg py-1 z-30 text-xs"
        >
          {canPrint && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPrint();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)] cursor-pointer"
            >
              <PrinterIcon className="w-4 h-4 text-[var(--bm-text-secondary)]" />
              Print PDF
            </button>
          )}
          {canDownload && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDownload();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)] cursor-pointer"
            >
              <DownloadIcon className="w-4 h-4 text-[var(--bm-text-secondary)]" />
              Download PDF
            </button>
          )}
          {canShare && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onShare('whatsapp');
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)] cursor-pointer"
              >
                <ShareIcon className="w-4 h-4 text-[var(--bm-text-secondary)]" />
                Share via WhatsApp
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onShare('email');
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)] cursor-pointer"
              >
                <MailIcon className="w-4 h-4 text-[var(--bm-text-secondary)]" />
                Share via Email
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
