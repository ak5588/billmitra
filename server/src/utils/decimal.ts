import mongoose from 'mongoose';
import { HttpError } from './httpError';

/**
 * Maximum technical unit rate supported in Phase 4 (INR): 999,999,999.9999 (~100 crore per unit)
 * with up to 4 fractional decimal places stored exactly as MongoDB Decimal128.
 */
export const MAX_RATE_STRING = '999999999.9999';
export const MAX_RATE_INTEGER_PART = 999999999n;
const RATE_REGEX = /^\d+(?:\.\d{1,4})?$/;

export function parseOptionalRateDecimal(raw: unknown): mongoose.Types.Decimal128 | null {
  if (raw === undefined || raw === null) return null;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw new HttpError(
        400,
        'Default rate must be a finite decimal value.',
        'VALIDATION_ERROR',
        { defaultRate: 'Enter a valid non-negative decimal rate.' }
      );
    }
    throw new HttpError(
      400,
      'Default rate must be provided as a decimal string (e.g. "125.5000") or null.',
      'VALIDATION_ERROR',
      { defaultRate: 'Send defaultRate as a decimal string.' }
    );
  }

  if (typeof raw !== 'string') {
    throw new HttpError(400, 'Default rate must be a decimal string or null.', 'VALIDATION_ERROR', {
      defaultRate: 'Invalid default rate.',
    });
  }

  const trimmed = raw.trim();
  if (trimmed === '') return null;

  if (/[eE]/.test(trimmed)) {
    throw new HttpError(
      400,
      'Scientific notation is not allowed for default rate.',
      'VALIDATION_ERROR',
      { defaultRate: 'Enter a plain decimal number without exponent notation.' }
    );
  }

  if (trimmed.startsWith('-')) {
    throw new HttpError(400, 'Default rate cannot be negative.', 'VALIDATION_ERROR', {
      defaultRate: 'Default rate must be 0 or greater.',
    });
  }

  if (!RATE_REGEX.test(trimmed)) {
    throw new HttpError(
      400,
      'Default rate must be a non-negative decimal with at most 4 decimal places.',
      'VALIDATION_ERROR',
      { defaultRate: 'Use digits only with up to 4 decimal places.' }
    );
  }

  const [intPartRaw, fracPart = ''] = trimmed.split('.');
  const intNormalized = intPartRaw.replace(/^0+(?=\d)/, '') || '0';
  const intBig = BigInt(intNormalized);

  if (intBig > MAX_RATE_INTEGER_PART) {
    throw new HttpError(
      400,
      `Default rate must not exceed ${MAX_RATE_STRING}.`,
      'VALIDATION_ERROR',
      { defaultRate: `Maximum allowed rate is ${MAX_RATE_STRING}.` }
    );
  }

  const canonical = fracPart.length > 0 ? `${intNormalized}.${fracPart}` : intNormalized;
  return mongoose.Types.Decimal128.fromString(canonical);
}

export function serializeDecimal128(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'object' && value !== null && 'toString' in value) {
    const str = String(value.toString());
    return str === '' ? null : str;
  }
  return typeof value === 'string' && value !== '' ? value : null;
}
