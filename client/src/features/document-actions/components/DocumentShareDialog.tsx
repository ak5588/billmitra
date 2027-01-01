import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { CloseIcon, DownloadIcon, MailIcon, ShareIcon } from '../../../components/ui/Icons';
import type { DocumentActionTarget, PreparedPdfArtifact, ShareChannel } from '../types';
import { buildDefaultShareMessage, buildMailtoUrl, buildWhatsAppChatUrl } from '../utils/documentMessages';
import { normalizeInternationalPhone, validateShareEmail } from '../utils/normalizeRecipient';
import { detectPdfShareSupport } from '../utils/shareCapabilities';
import { downloadPdfBlob } from '../services/documentDownloadService';
import { invokeNativePdfShare } from '../services/documentShareService';

interface DocumentShareDialogProps {
  open: boolean;
  channel: ShareChannel | null;
  target: DocumentActionTarget | null;
  preparedArtifact: PreparedPdfArtifact | null;
  isPreparingPdf: boolean;
  onPreparePdf: () => Promise<PreparedPdfArtifact | null>;
  onClose: () => void;
}

async function copyTextSafe(value: string): Promise<boolean> {
  if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
    return false;
  }
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export const DocumentShareDialog: React.FC<DocumentShareDialogProps> = ({
  open,
  channel,
  target,
  preparedArtifact,
  isPreparingPdf,
  onPreparePdf,
  onClose,
}) => {
  const isDraft = target ? target.status !== 'issued' : true;
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const [recipient, setRecipient] = useState('');
  const [assumeIndiaCode, setAssumeIndiaCode] = useState(true);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [draftConfirmed, setDraftConfirmed] = useState(false);
  const [statusNote, setStatusNote] = useState<{ kind: 'info' | 'warning' | 'error'; text: string } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isSharingNative, setIsSharingNative] = useState(false);

  const capabilities = useMemo(() => detectPdfShareSupport(), [open]);

  // Reset fields whenever dialog opens for a new target/channel.
  useEffect(() => {
    if (!open || !target || !channel) return;
    const defaults = buildDefaultShareMessage({
      type: target.type,
      status: target.status,
      businessName: target.businessName,
      documentNumber: target.status === 'issued' ? target.documentNumber : undefined,
    });
    setRecipient(
      channel === 'whatsapp' ? target.customerPhone || '' : target.customerEmail || ''
    );
    setAssumeIndiaCode(true);
    setSubject(defaults.subject);
    setMessage(defaults.message);
    setDraftConfirmed(false);
    setStatusNote(null);
    setCopiedField(null);
    setIsSharingNative(false);
  }, [channel, open, target]);

  // Manage focus trap, Escape closing, and focus restoration.
  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const el = dialogRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), button:not([disabled])'
      );
      el?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPreparingPdf && !isSharingNative) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      prevFocusRef.current?.focus();
    };
  }, [isPreparingPdf, isSharingNative, onClose, open]);

  if (!open || !channel || !target) return null;

  const isWhatsApp = channel === 'whatsapp';
  const isSandbox = Boolean(target.sandboxMode);
  const draftGateSatisfied = !isDraft || draftConfirmed;

  const phoneCheck = isWhatsApp
    ? normalizeInternationalPhone(recipient, assumeIndiaCode ? '91' : undefined)
    : null;
  const emailCheck = !isWhatsApp ? validateShareEmail(recipient) : null;
  const recipientValid = isWhatsApp ? Boolean(phoneCheck?.valid) : Boolean(emailCheck?.valid);

  const handleCopy = async (label: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedField(label);
      window.setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 2500);
    } else {
      setStatusNote({
        kind: 'warning',
        text: `Clipboard access was blocked. Please select and copy the ${label.toLowerCase()} manually.`,
      });
    }
  };

  const handleDownloadForAttachment = async () => {
    setStatusNote(null);
    const artifact = preparedArtifact || (await onPreparePdf());
    if (!artifact) return;
    downloadPdfBlob(artifact.blob, artifact.filename);
    setStatusNote({
      kind: 'info',
      text: `PDF download started (${artifact.filename}). Attach it manually in ${isWhatsApp ? 'WhatsApp' : 'your email app'}.`,
    });
  };

  const handlePreparePdfClick = async () => {
    setStatusNote(null);
    const artifact = await onPreparePdf();
    if (artifact) {
      setStatusNote({
        kind: 'info',
        text: `PDF ready (${artifact.filename}). Tap "Share PDF" to open your device share sheet.`,
      });
    }
  };

  const handleNativeShare = async () => {
    if (!draftGateSatisfied || !preparedArtifact) return;
    if (isSandbox) {
      setStatusNote({
        kind: 'info',
        text: `TEST MODE — Simulated native share for ${preparedArtifact.filename}. No real recipient or external app was contacted.`,
      });
      return;
    }
    setIsSharingNative(true);
    setStatusNote(null);
    try {
      const pdfFile = new File([preparedArtifact.blob], preparedArtifact.filename, {
        type: 'application/pdf',
      });
      const res = await invokeNativePdfShare({
        file: pdfFile,
        title: isWhatsApp ? preparedArtifact.filename : subject.trim() || preparedArtifact.filename,
        text: message,
      });
      setStatusNote({
        kind:
          res.outcome === 'opened'
            ? 'info'
            : res.outcome === 'cancelled'
              ? 'warning'
              : 'error',
        text: res.message,
      });
    } finally {
      setIsSharingNative(false);
    }
  };

  const handleOpenManualComposer = () => {
    if (!draftGateSatisfied) return;
    if (isWhatsApp) {
      if (!phoneCheck?.valid) {
        setStatusNote({ kind: 'error', text: phoneCheck?.error || 'Enter a valid phone number.' });
        return;
      }
      if (isSandbox) {
        setStatusNote({
          kind: 'info',
          text: `TEST MODE — Simulated WhatsApp handoff to ${phoneCheck.e164}. No external app was opened and no message was sent.`,
        });
        return;
      }
      const url = buildWhatsAppChatUrl(phoneCheck.waDigits, message);
      window.open(url, '_blank', 'noopener,noreferrer');
      setStatusNote({
        kind: 'info',
        text: 'WhatsApp chat opened with your message. Attach the downloaded PDF manually — BillMitra does not track delivery.',
      });
      return;
    }

    if (!emailCheck?.valid) {
      setStatusNote({ kind: 'error', text: emailCheck?.error || 'Enter a valid email address.' });
      return;
    }
    if (isSandbox) {
      setStatusNote({
        kind: 'info',
        text: `TEST MODE — Simulated Email handoff to ${emailCheck.email}. No email composer was opened and no email was sent.`,
      });
      return;
    }
    const mailto = buildMailtoUrl(emailCheck.email, subject, message);
    window.location.href = mailto;
    setStatusNote({
      kind: 'info',
      text: 'Email composer opened with your draft message. Attach the downloaded PDF manually — BillMitra does not send or track emails.',
    });
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (!isPreparingPdf && !isSharingNative) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bm-share-dialog-title"
        className="bg-[var(--bm-surface-elevated)] border border-[var(--bm-border)] rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 text-[var(--bm-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="bm-share-dialog-title" className="text-lg font-semibold flex items-center gap-2">
              {isWhatsApp ? <ShareIcon className="w-5 h-5" /> : <MailIcon className="w-5 h-5" />}
              <span>{isWhatsApp ? 'Share via WhatsApp' : 'Share via Email'}</span>
            </h2>
            <p className="text-xs text-[var(--bm-text-muted)] mt-0.5">
              Free manual sharing — no public link is created and no PDF is stored on the server.
            </p>
          </div>
          <button
            type="button"
            disabled={isPreparingPdf || isSharingNative}
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] cursor-pointer disabled:opacity-50"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {isSandbox && (
          <div className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-3 py-2 text-xs font-semibold">
            SANDBOX TEST MODE — External WhatsApp/Email handoffs are simulated so no real recipient is contacted.
          </div>
        )}

        {isDraft && (
          <div className="rounded-lg bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] p-3 space-y-2.5 text-xs">
            <p className="font-semibold">
              DRAFT DOCUMENT — Not Officially Issued
            </p>
            <p>
              This PDF carries a mandatory DRAFT watermark and has no official document number.
              Verify before sharing externally.
            </p>
            <label className="flex items-start gap-2 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={draftConfirmed}
                onChange={(e) => setDraftConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[var(--bm-primary)]"
              />
              <span>I understand this is a draft (not issued) and still want to share it externally.</span>
            </label>
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="bm-share-recipient" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
              {isWhatsApp ? 'Recipient Phone Number' : 'Recipient Email Address'}
            </label>
            <input
              id="bm-share-recipient"
              type={isWhatsApp ? 'tel' : 'email'}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={isWhatsApp ? '+91 98765 43210' : 'customer@example.com'}
              autoComplete="off"
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]"
            />
            {isWhatsApp && (
              <label className="flex items-center gap-2 text-xs text-[var(--bm-text-muted)] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assumeIndiaCode}
                  onChange={(e) => setAssumeIndiaCode(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--bm-primary)]"
                />
                <span>Use +91 country code for 10-digit numbers without a prefix</span>
              </label>
            )}
            {recipient.trim() && !recipientValid && (
              <p className="text-xs text-[var(--bm-danger-text)]">
                {isWhatsApp ? phoneCheck?.error : emailCheck?.error}
              </p>
            )}
          </div>

          {!isWhatsApp && (
            <div className="space-y-1">
              <label htmlFor="bm-share-subject" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
                Email Subject
              </label>
              <input
                id="bm-share-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]"
              />
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="bm-share-message" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
              Message (editable before sharing)
            </label>
            <textarea
              id="bm-share-message"
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)] resize-y"
            />
          </div>
        </div>

        {/* Native PDF file share (when supported on HTTPS / mobile devices) */}
        <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-muted)]/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--bm-text)]">
              Option 1: Native PDF File Share
            </p>
            <span className="text-[11px] text-[var(--bm-text-muted)]">
              {capabilities.canShareFiles ? 'Supported' : 'Not supported'}
            </span>
          </div>
          {capabilities.canShareFiles ? (
            <div className="flex flex-wrap gap-2">
              {!preparedArtifact ? (
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={isPreparingPdf}
                  disabled={!draftGateSatisfied}
                  onClick={() => void handlePreparePdfClick()}
                >
                  Prepare PDF
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  isLoading={isSharingNative}
                  disabled={!draftGateSatisfied}
                  onClick={() => void handleNativeShare()}
                >
                  <ShareIcon className="w-4 h-4" />
                  Share PDF
                </Button>
              )}
              {preparedArtifact && (
                <span className="text-[11px] text-[var(--bm-text-muted)] self-center truncate max-w-[220px]">
                  Ready: {preparedArtifact.filename}
                </span>
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--bm-text-muted)]">{capabilities.reason}</p>
          )}
        </div>

        {/* Manual fallback — always available */}
        <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-muted)]/60 p-3 space-y-2.5">
          <p className="text-xs font-semibold text-[var(--bm-text)]">
            {capabilities.canShareFiles
              ? 'Option 2: Manual Download & Attach'
              : 'Manual Download & Attach'}
          </p>
          <p className="text-xs text-[var(--bm-text-muted)]">
            {isWhatsApp
              ? 'Download the PDF, open WhatsApp with your prefilled message, and attach the file manually. Note: wa.me links cannot attach PDFs automatically.'
              : 'Download the PDF, open your email app with the prefilled subject/message, and attach the file manually. BillMitra does not send emails automatically.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              isLoading={isPreparingPdf}
              onClick={() => void handleDownloadForAttachment()}
            >
              <DownloadIcon className="w-4 h-4" />
              Download PDF
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!draftGateSatisfied || !recipientValid}
              onClick={handleOpenManualComposer}
            >
              {isWhatsApp ? 'Open WhatsApp Chat' : 'Open Email Composer'}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => void handleCopy(isWhatsApp ? 'Phone' : 'Email', recipient)}
              className="text-[var(--bm-primary)] hover:underline cursor-pointer"
            >
              {copiedField === (isWhatsApp ? 'Phone' : 'Email')
                ? 'Copied recipient'
                : `Copy ${isWhatsApp ? 'Phone' : 'Email'}`}
            </button>
            {!isWhatsApp && (
              <button
                type="button"
                onClick={() => void handleCopy('Subject', subject)}
                className="text-[var(--bm-primary)] hover:underline cursor-pointer"
              >
                {copiedField === 'Subject' ? 'Copied subject' : 'Copy Subject'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopy('Message', message)}
              className="text-[var(--bm-primary)] hover:underline cursor-pointer"
            >
              {copiedField === 'Message' ? 'Copied message' : 'Copy Message'}
            </button>
          </div>
        </div>

        {statusNote && (
          <div
            role={statusNote.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-lg px-3 py-2 text-xs ${
              statusNote.kind === 'error'
                ? 'bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)]'
                : statusNote.kind === 'warning'
                  ? 'bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)]'
                  : 'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]'
            }`}
          >
            {statusNote.text}
          </div>
        )}

        <p className="text-[11px] text-[var(--bm-text-muted)]">
          BillMitra does not track whether a document was sent, delivered, read, or printed.
        </p>

        <div className="flex justify-end pt-1">
          <Button
            variant="outline"
            size="sm"
            disabled={isPreparingPdf || isSharingNative}
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
