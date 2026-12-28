export const INDIA_TIMEZONE = 'Asia/Kolkata';
export const MAX_SEQUENCE_NUMBER = 99999; // Fixed 5-digit padded sequence -> max 16 chars total
export const MAX_DOCUMENT_NUMBER_LENGTH = 16; // CGST Rule 46(b)
export const PREFIX_REGEX = /^[A-Z0-9]{1,4}$/;
export const FY_CODE_REGEX = /^\d{2}-\d{2}$/;

const DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: INDIA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns the business date in Asia/Kolkata timezone as YYYY-MM-DD.
 * Never depends on the host server's local timezone.
 */
export function getIndiaBusinessDate(now: Date = new Date()): string {
  const parts = DATE_FORMATTER.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Failed to compute India business date.');
  }
  return `${year}-${month}-${day}`;
}

/**
 * Computes Indian Financial Year (April 1 – March 31) from a YYYY-MM-DD India date.
 */
export function getIndianFinancialYear(indiaDate: string): {
  code: string;
  label: string;
  startYear: number;
  endYear: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(indiaDate);
  if (!match) {
    throw new Error(`Invalid India business date "${indiaDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  const code = `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
  const label = `${startYear}-${String(endYear).slice(-2)}`;
  return { code, label, startYear, endYear };
}

export function validateNumberPrefix(prefix: string): string {
  if (typeof prefix !== 'string') {
    throw new Error('Prefix must be a string.');
  }
  const normalized = prefix.trim().toUpperCase();
  if (!PREFIX_REGEX.test(normalized)) {
    throw new Error('Prefix must be 1 to 4 uppercase letters or digits (A–Z, 0–9).');
  }
  return normalized;
}

export function formatDocumentNumber(prefix: string, fyCode: string, seqNumber: number): string {
  const cleanPrefix = validateNumberPrefix(prefix);
  if (!FY_CODE_REGEX.test(fyCode)) {
    throw new Error(`Invalid financial year code "${fyCode}".`);
  }
  if (!Number.isInteger(seqNumber) || seqNumber < 1 || seqNumber > MAX_SEQUENCE_NUMBER) {
    throw new Error(
      `Sequence number ${seqNumber} is outside the supported range (1..${MAX_SEQUENCE_NUMBER}).`
    );
  }
  const formatted = `${cleanPrefix}/${fyCode}/${String(seqNumber).padStart(5, '0')}`;
  if (formatted.length > MAX_DOCUMENT_NUMBER_LENGTH) {
    throw new Error(
      `Formatted document number "${formatted}" exceeds ${MAX_DOCUMENT_NUMBER_LENGTH} characters.`
    );
  }
  return formatted;
}
