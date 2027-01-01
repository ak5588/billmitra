import React from 'react';
import { StatusBadge } from '../../../components/ui/StatusBadge';

interface InvoiceIssueConfirmationProps {
  realIssuanceEnabled: boolean;
  templateAssigned: boolean;
}

export const InvoiceIssueConfirmation: React.FC<InvoiceIssueConfirmationProps> = ({
  realIssuanceEnabled,
  templateAssigned,
}) => {
  return (
    <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--bm-text)]">Controlled Invoice Issuance</h3>
        <StatusBadge
          label={realIssuanceEnabled ? 'Ready' : 'Issuance Disabled'}
          tone={realIssuanceEnabled ? 'success' : 'warning'}
        />
      </div>
      <p className="text-xs text-[var(--bm-text-secondary)] leading-relaxed">
        Final invoice issuance and official financial-year numbering remain{' '}
        <strong>server-locked</strong> until qualified GST statutory review and explicit activation
        approval are complete. You can safely save, edit, duplicate, delete, and preview drafts
        without reserving any invoice number.
      </p>
      <p className="text-xs text-[var(--bm-primary-soft-text)] bg-[var(--bm-primary-soft)] rounded-lg px-3 py-2">
        To <strong>Print</strong>, <strong>Download PDF</strong>, or share a draft via{' '}
        <strong>WhatsApp</strong> or <strong>Email</strong>, click <strong>Save &amp; Preview</strong>{' '}
        (or open the document from <strong>Invoices</strong> / <strong>Document History</strong>).
      </p>
      {!templateAssigned && (
        <p className="text-xs text-[var(--bm-warning-text)]">
          Note: No published invoice template is currently assigned to your business. Draft saving
          works, and your administrator can assign a template to enable PDF draft previews.
        </p>
      )}
    </div>
  );
};
