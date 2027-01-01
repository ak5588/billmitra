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
 * is Indian unless an explicit defaultCountryDigits (e.g. '91') is supplied.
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
      error: 'Include country code (e.g. +91...) or enable the +91 default for 10-digit numbers.',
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
