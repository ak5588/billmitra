import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import { PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';

export const BusinessWorkspacePage: React.FC = () => {
  const { businessContext } = useOutletContext<BusinessOutletContext>();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${businessContext.account.name || businessContext.account.email}`}
        subtitle={`${businessContext.companyName} • Business Workspace`}
        actions={<StatusBadge label={businessContext.status} tone="success" />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-[var(--bm-text-muted)] uppercase tracking-wider">
            Account Status
          </p>
          <p className="text-lg font-semibold capitalize text-[var(--bm-success-text)]">
            {businessContext.status}
          </p>
        </div>

        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-[var(--bm-text-muted)] uppercase tracking-wider">
            Configured Tax Mode
          </p>
          <p className="text-lg font-semibold uppercase text-[var(--bm-text)]">
            {businessContext.defaultTaxMode.replace('_', '-')}
          </p>
        </div>

        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-1 min-w-0">
          <p className="text-xs font-medium text-[var(--bm-text-muted)] uppercase tracking-wider">
            Owner Email
          </p>
          <p className="text-base font-semibold truncate text-[var(--bm-text)]">
            {businessContext.account.email}
          </p>
        </div>
      </div>

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--bm-text)]">Available Actions</h2>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/invoices/new"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-[var(--bm-primary)] hover:bg-[var(--bm-primary-hover)] text-white"
          >
            New Invoice Draft
          </Link>
          <Link
            to="/invoices"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Invoice Drafts
          </Link>
          <Link
            to="/quotations"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Quotations
          </Link>
          <Link
            to="/challans"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Delivery Challans
          </Link>
          <Link
            to="/documents/history"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Document History
          </Link>
          <Link
            to="/customers"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Manage Customers
          </Link>
          <Link
            to="/items"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Items &amp; Services
          </Link>
          {businessContext.showCompanyProfile && (
            <Link
              to="/company"
              className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
            >
              View Company Profile
            </Link>
          )}
          <Link
            to="/settings"
            className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium border border-[var(--bm-border-strong)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-muted)]"
          >
            Account Settings
          </Link>
        </div>
        <p className="text-sm text-[var(--bm-text-secondary)] border-t border-[var(--bm-border)] pt-4">
          Your business account is active and isolated. Invoice, quotation, and delivery challan
          drafting, unified document history, read-only document details, and on-demand PDF
          previews are available now. Real official issuance remains disabled for all document
          types until statutory review and explicit owner activation. Quotation/challan conversion,
          production print/download/sharing, and dashboard analytics belong to upcoming phases.
        </p>
      </div>
    </div>
  );
};
