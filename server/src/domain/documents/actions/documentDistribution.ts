import type { DocumentStatus, DocumentType } from '../../../types/document';

export interface FilenameInput {
  type: DocumentType;
  status: DocumentStatus;
  /** Official document number — included ONLY when status === 'issued'. */
  documentNumber?: string | null;
  documentDate?: string | null;
  fallbackDate?: string | null;
  revision?: number;
  shortId?: string | null;
  /** When true, prefixes filename with TEST- to clearly distinguish sandbox PDFs. */
  isSandbox?: boolean;
}

const TYPE_LABEL: Record<DocumentType, string> = {
  invoice: 'Invoice',
  quotation: 'Quotation',
  challan: 'Challan',
};

function sanitizeSegment(raw: string): string {
  return raw
    .replace(/[\r\n\0-\x1f\x7f]/g, '')
    .replace(/\.\.+/g, '')
    .replace(/[\/\\:*?"<>|]+/g, '-')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

/**
 * Generates a safe, standardized PDF filename free of path traversal, CRLF/header
 * injection, slashes, and unnecessary PII. Never exposes reserved pending numbers
 * or fabricates an official number for drafts.
 */
export function buildSafeDocumentFilename(input: FilenameInput): string {
  const prefix = TYPE_LABEL[input.type] || 'Document';

  let base: string;
  if (input.status === 'issued' && input.documentNumber && input.documentNumber.trim()) {
    const cleanNo = sanitizeSegment(input.documentNumber.trim());
    base = cleanNo ? `${prefix}-${cleanNo}` : `${prefix}-Issued`;
  } else {
    const rawDate = (input.fallbackDate || input.documentDate || '').slice(0, 10);
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : 'undated';
    const parts = [prefix, 'DRAFT', cleanDate];
    if (typeof input.revision === 'number' && Number.isInteger(input.revision) && input.revision >= 0) {
      parts.push(`r${input.revision}`);
    } else if (input.shortId) {
      const cleanId = sanitizeSegment(input.shortId).slice(-6);
      if (cleanId) parts.push(cleanId);
    }
    base = parts.join('-');
  }

  const testPrefix = input.isSandbox ? 'TEST-' : '';
  const bounded = sanitizeSegment(`${testPrefix}${base}`).slice(0, 110) || `${testPrefix}${prefix}-Document`;
  return `${bounded}.pdf`;
}

export interface PhoneNormalizationResult {
  valid: boolean;
  /** Digits-only international number suitable for wa.me/<digits> (no '+'). */
  waDigits: string;
  /** E.164 display string (+<digits>). */
  e164: string;
  error?: string;
}

/**
 * Normalizes international phone numbers conservatively without assuming every input
 * is Indian unless an explicit defaultCountryDigits (e.g. '91') is passed.
 * Rejects ambiguous, too-short, too-long, or non-phone strings.
 */
export function normalizeInternationalPhone(
  raw: string,
  defaultCountryDigits?: string
): PhoneNormalizationResult {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, waDigits: '', e164: '', error: 'Enter a recipient phone number.' };
  }
  if (/[\r\n\0]/.test(trimmed) || /[A-Za-z]/.test(trimmed)) {
    return { valid: false, waDigits: '', e164: '', error: 'Phone number contains invalid characters.' };
  }

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[\s\-().]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) {
    return { valid: false, waDigits: '', e164: '', error: 'Use digits, spaces, hyphens, or leading + only.' };
  }

  let full = digits;
  if (hasPlus) {
    full = digits;
  } else if (digits.length === 10 && defaultCountryDigits && /^\d{1,3}$/.test(defaultCountryDigits)) {
    full = `${defaultCountryDigits}${digits}`;
  } else if (digits.startsWith('00') && digits.length > 10) {
    full = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0') && defaultCountryDigits === '91') {
    full = `91${digits.slice(1)}`;
  } else if (digits.length < 11) {
    return {
      valid: false,
      waDigits: '',
      e164: '',
      error: 'Include country code (e.g. +91...) or select a default country code for 10-digit numbers.',
    };
  }

  if (full.length < 10 || full.length > 15 || full.startsWith('0')) {
    return {
      valid: false,
      waDigits: '',
      e164: '',
      error: 'Enter a valid international phone number (10–15 digits including country code).',
    };
  }

  return { valid: true, waDigits: full, e164: `+${full}` };
}

export function validateShareEmail(raw: string): { valid: boolean; email: string; error?: string } {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, email: '', error: 'Enter a recipient email address.' };
  }
  if (trimmed.length > 254 || /[\r\n\0,;<> ]/.test(trimmed)) {
    return { valid: false, email: '', error: 'Enter a single valid email address.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return { valid: false, email: '', error: 'Enter a valid email address.' };
  }
  return { valid: true, email: trimmed };
}

export function buildDefaultShareMessage(params: {
  type: DocumentType;
  status: DocumentStatus;
  businessName?: string | null;
  documentNumber?: string | null;
}): { subject: string; message: string } {
  const isDraft = params.status !== 'issued';
  const biz = (params.businessName || '').trim() || 'Our Business';
  const cleanNo =
    !isDraft && params.documentNumber && params.documentNumber.trim()
      ? params.documentNumber.trim()
      : '';

  if (params.type === 'quotation') {
    if (isDraft) {
      return {
        subject: `Draft Quotation — ${biz}`,
        message: [
          'Hello,',
          '',
          'Please find attached our draft quotation for your review.',
          '',
          'This document is a draft and has not been officially issued.',
          '',
          'Regards,',
          biz,
        ].join('\n'),
      };
    }
    return {
      subject: cleanNo ? `Quotation ${cleanNo} — ${biz}` : `Quotation — ${biz}`,
      message: [
        'Hello,',
        '',
        cleanNo
          ? `Please find attached Quotation ${cleanNo} for your review.`
          : 'Please find attached our quotation for your review.',
        '',
        'Kindly review the details and let us know if you require any further information.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  if (params.type === 'challan') {
    if (isDraft) {
      return {
        subject: `Draft Delivery Challan — ${biz}`,
        message: [
          'Hello,',
          '',
          'Please find attached the draft delivery challan for your reference.',
          '',
          'This document is a draft and has not been officially issued.',
          '',
          'Regards,',
          biz,
        ].join('\n'),
      };
    }
    return {
      subject: cleanNo ? `Delivery Challan ${cleanNo} — ${biz}` : `Delivery Challan — ${biz}`,
      message: [
        'Hello,',
        '',
        cleanNo
          ? `Please find attached Delivery Challan ${cleanNo} for your reference.`
          : 'Please find attached the delivery challan for your reference.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  if (isDraft) {
    return {
      subject: `Draft Invoice — ${biz}`,
      message: [
        'Hello,',
        '',
        'Please find attached the draft invoice for your review.',
        '',
        'This document is a draft and has not been officially issued.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  return {
    subject: cleanNo ? `Invoice ${cleanNo} — ${biz}` : `Invoice — ${biz}`,
    message: [
      'Hello,',
      '',
      cleanNo
        ? `Please find attached Invoice ${cleanNo} for your reference.`
        : 'Please find attached the invoice for your reference.',
      '',
      'Regards,',
      biz,
    ].join('\n'),
  };
}

export function buildWhatsAppChatUrl(waDigits: string, message: string): string {
  const cleanDigits = waDigits.replace(/\D/g, '');
  const cleanMsg = String(message ?? '').replace(/\0/g, '');
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(cleanMsg)}`;
}

export function buildMailtoUrl(email: string, subject: string, message: string): string {
  const cleanEmail = encodeURIComponent(email.trim());
  const cleanSubject = encodeURIComponent(String(subject ?? '').replace(/[\r\n\0]+/g, ' ').trim());
  const cleanBody = encodeURIComponent(String(message ?? '').replace(/\0/g, ''));
  return `mailto:${cleanEmail}?subject=${cleanSubject}&body=${cleanBody}`;
}
