/**
 * Indian financial-year boundaries, derived from the org's own configurable
 * `financial_year_start_month` (never hardcoded to April, per the spec's
 * "never hardcode legal thresholds/settings" rule — a few states/entities
 * use non-standard fiscal calendars, and this stays correct either way).
 */
export function getCurrentFinancialYearRange(startMonth: number, today: Date = new Date()): { from: string; to: string } {
  const y = today.getFullYear();
  const m = today.getMonth() + 1; // 1-12
  const startYear = m >= startMonth ? y : y - 1;
  // Built with Date.UTC (not `new Date(y, m, d)`) so the calendar date we
  // intend — e.g. "April 1" — survives toIsoDate's toISOString() call
  // unchanged. `new Date(y, m, d)` builds a local-time date; on a server
  // running in IST (UTC+5:30), converting that to UTC for toISOString()
  // rolls it back to the previous day, silently shifting both ends of the
  // financial year by a day (e.g. "2026-04-01" became "2026-03-31").
  const from = new Date(Date.UTC(startYear, startMonth - 1, 1));
  const to = new Date(Date.UTC(startYear + 1, startMonth - 1, 0)); // day 0 of next start month = last day of the month before
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function financialYearLabel(startMonth: number, today: Date = new Date()): string {
  const { from } = getCurrentFinancialYearRange(startMonth, today);
  const startYear = Number(from.slice(0, 4));
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}
