'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { payrollPeriodSchema } from '@/lib/validation/payroll';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listEntryAdjustments, getEmployeeActiveAdvances } from './queries';

export async function getEntryAdjustments(entryId: string) {
  return listEntryAdjustments(entryId);
}

export async function getEmployeeAdvances(employeeId: string) {
  return getEmployeeActiveAdvances(employeeId);
}

export async function createPayrollPeriod(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = payrollPeriodSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('payroll_periods')
      .insert({ ...parsed.data, organization_id: profile.organization_id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/payroll');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create payroll period.');
  }
}

export async function calculatePayrollPeriod(periodId: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_calculate_payroll_period', { p_period_id: periodId, p_actor: profile.id });
    if (error) throw error;
    revalidatePath(`/payroll/${periodId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not calculate payroll. Check that attendance for this period has been approved.');
  }
}

export async function approvePayrollPeriod(periodId: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_approve_payroll_period', { p_period_id: periodId, p_actor: profile.id });
    if (error) throw error;
    revalidatePath(`/payroll/${periodId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not approve payroll period.');
  }
}

export async function lockPayrollPeriod(periodId: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_lock_payroll_period', { p_period_id: periodId, p_actor: profile.id });
    if (error) throw error;
    revalidatePath(`/payroll/${periodId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not lock payroll period.');
  }
}

export async function setStatutoryAmounts(entryId: string, pf: number, esi: number, pt: number, tds: number): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_set_payroll_statutory_amounts', {
      p_entry_id: entryId, p_pf: pf, p_esi: esi, p_pt: pt, p_tds: tds, p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/payroll', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update statutory amounts.');
  }
}

export async function addPayrollAdjustment(
  entryId: string,
  adjustmentType: 'bonus' | 'allowance' | 'reimbursement' | 'deduction' | 'penalty' | 'manual',
  amount: number,
  reason: string
): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_add_payroll_adjustment', {
      p_entry_id: entryId, p_adjustment_type: adjustmentType, p_amount: amount, p_reason: reason, p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/payroll', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not add adjustment.');
  }
}

export async function recordAdvanceRepayment(advanceId: string, entryId: string | null, amount: number): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_record_advance_repayment', {
      p_employee_advance_id: advanceId, p_payroll_entry_id: entryId, p_amount: amount, p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/payroll', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record repayment.');
  }
}

export async function recordPayrollPayment(entryId: string, amount: number, reference: string | null, accountId: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_record_payroll_payment', {
      p_entry_id: entryId, p_amount: amount, p_reference: reference, p_financial_account_id: accountId, p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/payroll', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record payroll payment.');
  }
}

export async function createEmployeeAdvance(employeeId: string, amount: number, reason: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('employee_advances').insert({
      organization_id: profile.organization_id,
      employee_id: employeeId,
      amount,
      balance: amount,
      reason,
      created_by: profile.id,
    });
    if (error) throw error;
    revalidatePath('/payroll', 'layout');
    revalidatePath('/employees');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record advance.');
  }
}
