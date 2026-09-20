import { createClient } from '@/lib/supabase/server';
import type { PayrollPeriod, PayrollEntry, PayrollAdjustment, EmployeeAdvance } from '@/lib/types/database';

export async function listPayrollPeriods(organizationId: string): Promise<PayrollPeriod[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('payroll_periods')
    .select('*')
    .eq('organization_id', organizationId)
    .order('start_date', { ascending: false });
  return (data ?? []) as PayrollPeriod[];
}

export async function getPayrollPeriod(id: string): Promise<PayrollPeriod | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('payroll_periods').select('*').eq('id', id).maybeSingle();
  return (data as PayrollPeriod) ?? null;
}

export async function listPayrollEntries(periodId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('payroll_entries')
    .select('*, employees(full_name, employee_code, wage_method)')
    .eq('payroll_period_id', periodId)
    .order('created_at');

  return (data ?? []).map((row: any) => ({
    ...row,
    employee_name: row.employees?.full_name ?? 'Unknown',
    employee_code: row.employees?.employee_code ?? '',
  })) as (PayrollEntry & { employee_name: string; employee_code: string })[];
}

export async function listEntryAdjustments(entryId: string): Promise<PayrollAdjustment[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('payroll_adjustments').select('*').eq('payroll_entry_id', entryId).order('created_at');
  return (data ?? []) as PayrollAdjustment[];
}

export async function getEmployeeActiveAdvances(employeeId: string): Promise<EmployeeAdvance[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('employee_advances')
    .select('*')
    .eq('employee_id', employeeId)
    .eq('status', 'active')
    .order('advance_date');
  return (data ?? []) as EmployeeAdvance[];
}

export async function payrollPeriodTotals(periodId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('payroll_entries').select('gross_earnings, net_pay, paid_amount').eq('payroll_period_id', periodId);
  return (data ?? []).reduce(
    (acc, r) => {
      acc.gross += Number(r.gross_earnings ?? 0);
      acc.net += Number(r.net_pay ?? 0);
      acc.paid += Number(r.paid_amount ?? 0);
      return acc;
    },
    { gross: 0, net: 0, paid: 0 }
  );
}
