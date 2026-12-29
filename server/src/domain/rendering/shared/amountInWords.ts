const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o === 0 ? TENS[t] : `${TENS[t]} ${ONES[o]}`;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(num / 10_000_000);
  let rem = num % 10_000_000;

  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
  }

  const lakh = Math.floor(rem / 100_000);
  rem = rem % 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(rem / 1_000);
  rem = rem % 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  }

  if (rem > 0) {
    parts.push(threeDigitsToWords(rem));
  }

  return parts.join(' ');
}

/**
 * Converts authoritative non-negative integer paise to Indian currency words.
 * Example: 1234567 -> "Rupees Twelve Thousand Three Hundred Forty Five and Sixty Seven Paise Only"
 */
export function amountInWordsINR(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error('amountInWordsINR requires a non-negative safe integer paise value.');
  }
  const rupees = Math.floor(paise / 100);
  const remPaise = paise % 100;

  if (rupees === 0 && remPaise === 0) {
    return 'Rupees Zero Only';
  }
  if (remPaise === 0) {
    return `Rupees ${integerToIndianWords(rupees)} Only`;
  }
  if (rupees === 0) {
    return `${twoDigitsToWords(remPaise)} Paise Only`;
  }
  return `Rupees ${integerToIndianWords(rupees)} and ${twoDigitsToWords(remPaise)} Paise Only`;
}
