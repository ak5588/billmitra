import React from 'react';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';

export const DocumentTypeBadge: React.FC<{ type: DocumentType }> = ({ type }) => {
  if (type === 'invoice') return <StatusBadge label="Invoice" tone="info" />;
  if (type === 'quotation') return <StatusBadge label="Quotation" tone="neutral" />;
  return <StatusBadge label="Challan" tone="neutral" />;
};

export const DocumentLifecycleBadge: React.FC<{ status: DocumentStatus }> = ({ status }) => {
  if (status === 'issued') return <StatusBadge label="Issued" tone="success" />;
  if (status === 'issuance_pending') return <StatusBadge label="Pending" tone="warning" />;
  return <StatusBadge label="Draft" tone="info" />;
};
