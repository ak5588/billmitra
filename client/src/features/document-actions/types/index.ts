import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';

export type ShareChannel = 'whatsapp' | 'email';

export type ActionLifecycleKind =
  | 'idle'
  | 'preparing'
  | 'success'
  | 'info'
  | 'warning'
  | 'error';

export interface ActionFeedbackState {
  kind: ActionLifecycleKind;
  message: string;
  /** Optional direct URL to open the raw PDF blob when inline iframe print is unsupported. */
  fallbackPdfUrl?: string | null;
}

export interface DocumentActionTarget {
  id: string;
  type: DocumentType;
  status: DocumentStatus;
  revision?: number;
  documentNumber?: string | null;
  documentDate?: string | null;
  updatedAt?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  businessName?: string | null;
  /** Read-only indicator from trusted server context; mocks external share handoffs when true. */
  sandboxMode?: boolean;
  /** Server-derived eligibility flags. If omitted, defaults conservatively based on status. */
  canPrint?: boolean;
  canDownload?: boolean;
  canShare?: boolean;
}

export interface PreparedPdfArtifact {
  cacheKey: string;
  blob: Blob;
  bytes: ArrayBuffer;
  filename: string;
  objectUrl: string;
}

export interface ShareCapabilities {
  canShareFiles: boolean;
  reason?: string;
}
