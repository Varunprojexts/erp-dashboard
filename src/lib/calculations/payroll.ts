/**
 * Payroll math. Mirrors supabase/migrations/0010_functions_payroll.sql
 * (fn_calculate_payroll_period) field-for-field, so the payroll preview
 * screen (before the user clicks "Calculate", which calls the RPC) shows
 * numbers that match what the database will actually compute. The RPC
 * result is always what gets persisted — this module never writes
 * anything, it only previews.
 */
import { roundCurrency } from './currency';

export type WageMethod = 'hourly' | 'daily' | 'monthly';
export type PayrollDayRule = 'calendar_days' | 'fixed_26' | 'fixed_30';

export interface AttendanceDayInput {
  status:
    | 'present' | 'absent' | 'half_day' | 'paid_leave' | 'unpaid_leave'
    | 'weekly_off' | 'holiday' | 'sick_leave' | 'not_scheduled';
  regularHours: number;
  overtimeHours: number;
  approved: boolean;
}

export interface PayrollSettings {
  overtimeMultiplier: number;
  standardWorkingHoursPerDay: number;
  halfDayPayFraction: number;
  payableLeaveStatuses: string[];
}

function periodDayCount(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export function payrollDenominator(startDate: string, endDate: string, rule: PayrollDayRule): number {
  if (rule === 'fixed_26') return 26;
  if (rule === 'fixed_30') return 30;
  return periodDayCount(startDate, endDate);
}

/** Only approved attendance counts — draft/unapproved rows must never affect payroll (spec section 7/8). */
function approvedOnly(days: AttendanceDayInput[]): AttendanceDayInput[] {
  return days.filter((d) => d.approved);
}

export function sumRegularHours(days: AttendanceDayInput[]): number {
  return approvedOnly(days).reduce((sum, d) => sum + d.regularHours, 0);
}

export function sumOvertimeHours(days: AttendanceDayInput[]): number {
  return approvedOnly(days).reduce((sum, d) => sum + d.overtimeHours, 0);
}

/** Payable days for a daily-wage worker: 1 for a payable-leave status, halfDayPayFraction for half_day, else 0. */
export function sumPayableDays(days: AttendanceDayInput[], settings: PayrollSettings): number {
  return approvedOnly(days).reduce((sum, d) => {
    if (d.status === 'half_day') return sum + settings.halfDayPayFraction;
    if (settings.payableLeaveStatuses.includes(d.status)) return sum + 1;
    return sum;
  }, 0);
}

/** Unpaid-day-equivalents used to dock a monthly salary: the mirror image of sumPayableDays. */
export function sumUnpaidDayEquivalents(days: AttendanceDayInput[], settings: PayrollSettings): number {
  return approvedOnly(days).reduce((sum, d) => {
    if (d.status === 'half_day') return sum + (1 - settings.halfDayPayFraction);
    if (d.status === 'not_scheduled') return sum;
    if (settings.payableLeaveStatuses.includes(d.status)) return sum;
    return sum + 1;
  }, 0);
}

export interface BasePayResult {
  basePay: number;
  overtimeRate: number;
}

export function computeBasePay(
  wageMethod: WageMethod,
  rate: number,
  days: AttendanceDayInput[],
  settings: PayrollSettings,
  denominator: number
): BasePayResult {
  const overtimeMultiplier = settings.overtimeMultiplier;

  if (wageMethod === 'hourly') {
    const regularHours = sumRegularHours(days);
    return {
      basePay: roundCurrency(regularHours * rate),
      overtimeRate: rate * overtimeMultiplier,
    };
  }

  if (wageMethod === 'daily') {
    const payableDays = sumPayableDays(days, settings);
    return {
      basePay: roundCurrency(payableDays * rate),
      overtimeRate: (rate / settings.standardWorkingHoursPerDay) * overtimeMultiplier,
    };
  }

  // monthly
  const unpaidDayEquivalents = sumUnpaidDayEquivalents(days, settings);
  const basePay = Math.max(rate - (rate / denominator) * unpaidDayEquivalents, 0);
  return {
    basePay: roundCurrency(basePay),
    overtimeRate: (rate / denominator / settings.standardWorkingHoursPerDay) * overtimeMultiplier,
  };
}

export function computeOvertimePay(days: AttendanceDayInput[], overtimeRate: number): number {
  return roundCurrency(sumOvertimeHours(days) * overtimeRate);
}

export interface PayrollEntryPreview {
  basePay: number;
  overtimePay: number;
  overtimeRate: number;
  grossEarnings: number;
}

export function previewPayrollEntry(
  wageMethod: WageMethod,
  rate: number,
  days: AttendanceDayInput[],
  settings: PayrollSettings,
  startDate: string,
  endDate: string,
  payrollDayRule: PayrollDayRule,
  bonuses = 0,
  allowances = 0,
  reimbursements = 0
): PayrollEntryPreview {
  const denominator = payrollDenominator(startDate, endDate, payrollDayRule);
  const { basePay, overtimeRate } = computeBasePay(wageMethod, rate, days, settings, denominator);
  const overtimePay = computeOvertimePay(days, overtimeRate);
  return {
    basePay,
    overtimePay,
    overtimeRate: roundCurrency(overtimeRate),
    grossEarnings: roundCurrency(basePay + overtimePay + bonuses + allowances + reimbursements),
  };
}

/** Net pay = gross earnings - advances recovered - deductions - statutory - other recoveries (spec section 8). */
export function computeNetPay(
  grossEarnings: number,
  advancesRecovered: number,
  deductions: number,
  statutory: { pf: number; esi: number; pt: number; tds: number },
  otherRecoveries: number
): number {
  const statutoryTotal = statutory.pf + statutory.esi + statutory.pt + statutory.tds;
  return roundCurrency(grossEarnings - advancesRecovered - deductions - statutoryTotal - otherRecoveries);
}
