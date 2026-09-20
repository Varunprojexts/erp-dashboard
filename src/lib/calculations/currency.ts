/**
 * Indian Rupee formatting and rounding helpers. Pure functions, zero
 * dependencies — used both by the UI (formatINR) and, indirectly, as the
 * client-side mirror of the rounding rules the database functions use
 * (round to 2 decimal places, half away from zero), so a number shown in a
 * form preview matches what the server will actually persist.
 */

/**
 * Rounds to 2 decimal places using half-away-from-zero, matching Postgres's
 * numeric round(x, 2). Uses the exponential-notation trick rather than
 * Math.round(x * 100) / 100 directly: plain float multiplication gets
 * amounts like 1.005 wrong (1.005 * 100 === 100.49999999999999 in IEEE
 * 754 double precision, which rounds down to 1.00 instead of 1.01) —
 * unacceptable for money. Routing through toFixed/string conversion first
 * sidesteps that representation error.
 */
export function roundCurrency(amount: number): number {
  const sign = amount < 0 ? -1 : 1;
  const abs = Math.abs(amount);
  return sign * Number(`${Math.round(Number(`${abs}e2`))}e-2`);
}

/**
 * Formats a number using the Indian digit-grouping convention
 * (2,2,3 from the right: ₹12,50,000.00), which Intl's "en-IN" locale
 * produces natively.
 */
export function formatINR(amount: number, opts: { withSymbol?: boolean; decimals?: number } = {}): string {
  const { withSymbol = true, decimals = 2 } = opts;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(roundCurrency(amount));
  return withSymbol ? `₹${formatted}` : formatted;
}

/** Formats a whole number of workers/items/days using Indian grouping, no decimals. */
export function formatIndianNumber(value: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);
}

/** Formats a percentage to one decimal place, e.g. 12.5%. */
export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}
