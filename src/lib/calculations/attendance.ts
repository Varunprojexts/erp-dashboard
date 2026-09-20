/**
 * Client-side preview of the automatic regular/overtime split, mirroring
 * fn_upsert_attendance_row in supabase/migrations/0009_....sql, so the
 * attendance entry grid can show computed hours immediately on check-in/
 * check-out entry, before the row is saved. The RPC recomputes this
 * server-side regardless — this is preview-only, never authoritative.
 */
import { roundCurrency } from './currency';

export interface RegularOvertimeSplit {
  workedHours: number;
  regularHours: number;
  overtimeHours: number;
}

/** timeToMinutes("09:00") => 540 */
function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function computeRegularOvertimeSplit(
  checkIn: string,
  checkOut: string,
  standardWorkingHoursPerDay: number
): RegularOvertimeSplit {
  let minutes = timeToMinutes(checkOut) - timeToMinutes(checkIn);
  if (minutes < 0) minutes += 24 * 60; // overnight shift
  const workedHours = roundCurrency(minutes / 60);
  const regularHours = Math.min(workedHours, standardWorkingHoursPerDay);
  const overtimeHours = Math.max(roundCurrency(workedHours - standardWorkingHoursPerDay), 0);
  return { workedHours, regularHours: roundCurrency(regularHours), overtimeHours };
}
