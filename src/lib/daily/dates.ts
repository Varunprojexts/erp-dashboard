/** Calendar dates in India. Servers run in UTC, where "today" is still yesterday until 5:30 AM IST. */
const IST = 'Asia/Kolkata';

export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "28 Dec 2026" */
export function formatDay(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));
}

/** First days of this month and the ones before it, oldest first. */
export function lastMonths(today: string, count: number): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - count + i, 1)).toISOString().slice(0, 10));
}

/** The requested date if it is a real one that is not in the future, otherwise today. */
export function pickEntryDate(value: unknown, today: string = todayInIndia()): string {
  return isIsoDate(value) && value <= today ? value : today;
}

/** ?days=30 means the 30 days up to and including today. Anything else means a single day. */
export function pickDays(value: unknown): number | null {
  const n = typeof value === 'string' && /^\d{1,2}$/.test(value) ? Number(value) : 0;
  return n >= 2 && n <= 31 ? n : null;
}
