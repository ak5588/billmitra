import type { DocumentTaxMode } from '../calculation/calculateDocument';
import type { DocumentType } from '../../../types/document';

export interface DocumentIssuanceFlags {
  gstInvoice: boolean;
  nonGstInvoice: boolean;
  quotation: boolean;
  challan: boolean;
}

export interface IssuanceControlConfig {
  /** Highest-level global master lock. Disabled lock blocks ALL document types. */
  realIssuanceEnabled: boolean;
  /** Independent per-category controls. Can NEVER override realIssuanceEnabled: false. */
  documentIssuance: DocumentIssuanceFlags;
  /** Trusted server-only marker (true ONLY inside the isolated local sandbox entrypoint). */
  sandboxMode?: boolean;
}

export const LOCKED_ISSUANCE_CONFIG: Readonly<IssuanceControlConfig> = Object.freeze({
  realIssuanceEnabled: false,
  documentIssuance: Object.freeze({
    gstInvoice: false,
    nonGstInvoice: false,
    quotation: false,
    challan: false,
  }),
  sandboxMode: false,
});

export interface PublicIssuanceCapabilities {
  realIssuanceEnabled: boolean;
  documentIssuance: DocumentIssuanceFlags;
  sandboxMode: boolean;
}

export type IssuanceEligibilityResult =
  | { allowed: true }
  | {
      allowed: false;
      status: 503;
      code: 'REAL_ISSUANCE_DISABLED' | 'DOCUMENT_ISSUANCE_DISABLED';
      message: string;
    };

function isValidBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Validates and normalizes server-side issuance control configuration.
 * Missing, null, or malformed configuration ALWAYS fails closed to all-false.
 */
export function resolveIssuanceControl(input?: unknown): IssuanceControlConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      realIssuanceEnabled: false,
      documentIssuance: {
        gstInvoice: false,
        nonGstInvoice: false,
        quotation: false,
        challan: false,
      },
      sandboxMode: false,
    };
  }

  const raw = input as Record<string, unknown>;
  const masterEnabled = raw.realIssuanceEnabled === true;
  const docFlags =
    raw.documentIssuance &&
    typeof raw.documentIssuance === 'object' &&
    !Array.isArray(raw.documentIssuance)
      ? (raw.documentIssuance as Record<string, unknown>)
      : null;

  const readFlag = (key: keyof DocumentIssuanceFlags): boolean => {
    if (!masterEnabled || !docFlags) return false;
    return isValidBoolean(docFlags[key]) ? docFlags[key] === true : false;
  };

  return {
    realIssuanceEnabled: masterEnabled,
    documentIssuance: {
      gstInvoice: readFlag('gstInvoice'),
      nonGstInvoice: readFlag('nonGstInvoice'),
      quotation: readFlag('quotation'),
      challan: readFlag('challan'),
    },
    sandboxMode: raw.sandboxMode === true,
  };
}

/**
 * Evaluates whether issuance is permitted for a specific persisted document type and tax mode.
 * Always fails closed when the global lock is disabled or any flag is missing/invalid.
 */
export function evaluateIssuanceEligibility(
  control: IssuanceControlConfig | undefined,
  docType: DocumentType,
  taxMode: DocumentTaxMode
): IssuanceEligibilityResult {
  const safe = resolveIssuanceControl(control);

  if (!safe.realIssuanceEnabled) {
    return {
      allowed: false,
      status: 503,
      code: 'REAL_ISSUANCE_DISABLED',
      message:
        'Real document issuance is disabled. Document engine, template assignment, workflow verification, statutory review, and explicit issuance authorization are required.',
    };
  }

  if (docType === 'invoice') {
    const key = taxMode === 'gst' ? 'gstInvoice' : 'nonGstInvoice';
    if (!safe.documentIssuance[key]) {
      return {
        allowed: false,
        status: 503,
        code: 'DOCUMENT_ISSUANCE_DISABLED',
        message:
          taxMode === 'gst'
            ? 'GST invoice issuance is currently disabled.'
            : 'Non-GST invoice issuance is currently disabled.',
      };
    }
    return { allowed: true };
  }

  if (docType === 'quotation') {
    if (!safe.documentIssuance.quotation) {
      return {
        allowed: false,
        status: 503,
        code: 'DOCUMENT_ISSUANCE_DISABLED',
        message: 'Quotation issuance is currently disabled.',
      };
    }
    return { allowed: true };
  }

  if (docType === 'challan') {
    if (!safe.documentIssuance.challan) {
      return {
        allowed: false,
        status: 503,
        code: 'DOCUMENT_ISSUANCE_DISABLED',
        message: 'Delivery challan issuance is currently disabled.',
      };
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    status: 503,
    code: 'REAL_ISSUANCE_DISABLED',
    message: 'Issuance is disabled for this document type.',
  };
}

/**
 * Returns minimal read-only issuance capability booleans safe for UI consumption.
 * Never exposes environment details, secrets, or internal config objects.
 */
export function toPublicIssuanceCapabilities(
  control: IssuanceControlConfig | undefined
): PublicIssuanceCapabilities {
  const safe = resolveIssuanceControl(control);
  return {
    realIssuanceEnabled: safe.realIssuanceEnabled,
    documentIssuance: { ...safe.documentIssuance },
    sandboxMode: Boolean(safe.sandboxMode),
  };
}

/**
 * Resolves effective IssuanceControlConfig from server-only IssuanceDependencies.
 * Preserves backward compatibility for internal Phase 5 tests that pass only
 * `realIssuanceEnabled: true` (grants invoice GST/non-GST only; quotation/challan stay false).
 */
export function resolveControlFromDeps(deps?: {
  realIssuanceEnabled?: boolean;
  issuanceControl?: IssuanceControlConfig;
  sandboxMode?: boolean;
}): IssuanceControlConfig {
  if (!deps) return resolveIssuanceControl(LOCKED_ISSUANCE_CONFIG);
  if (deps.issuanceControl) {
    return resolveIssuanceControl({
      ...deps.issuanceControl,
      sandboxMode: deps.sandboxMode === true || deps.issuanceControl.sandboxMode === true,
    });
  }
  if (deps.realIssuanceEnabled === true) {
    return resolveIssuanceControl({
      realIssuanceEnabled: true,
      documentIssuance: {
        gstInvoice: true,
        nonGstInvoice: true,
        quotation: false,
        challan: false,
      },
      sandboxMode: deps.sandboxMode === true,
    });
  }
  return resolveIssuanceControl({
    realIssuanceEnabled: false,
    documentIssuance: {
      gstInvoice: false,
      nonGstInvoice: false,
      quotation: false,
      challan: false,
    },
    sandboxMode: deps.sandboxMode === true,
  });
}
