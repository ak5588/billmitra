/**
 * Pure integer-paise Indian currency formatter (no floating-point conversion).
 * Example: 1234567 -> "₹12,345.67"
 */
export function formatIndianRupeesFromPaise(
  paise: number,
  options: { withSymbol?: boolean } = {}
): string {
  const withSymbol = options.withSymbol !== false;
  if (!Number.isSafeInteger(paise)) {
    throw new Error('Currency formatting requires a safe integer paise value.');
  }
  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');

  const rawInt = String(rupees);
  let grouped: string;
  if (rawInt.length <= 3) {
    grouped = rawInt;
  } else {
    const lastThree = rawInt.slice(-3);
    const rest = rawInt.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${lastThree}`;
  }

  return `${isNegative ? '-' : ''}${withSymbol ? '₹' : ''}${grouped}.${frac}`;
}

export function formatPaisePlain(paise: number): string {
  return formatIndianRupeesFromPaise(paise, { withSymbol: false });
}
