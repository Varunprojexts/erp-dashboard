'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { expenseSchema, expenseCategorySchema, financialAccountSchema } from '@/lib/validation/expense';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listExpenseCategories, listFinancialAccounts, listVendorsForSelect } from './queries';

export async function getExpenseFormOptions() {
  const { profile } = await getCurrentProfile();
  const [categories, accounts, vendors] = await Promise.all([
    listExpenseCategories(profile.organization_id),
    listFinancialAccounts(profile.organization_id),
    listVendorsForSelect(profile.organization_id),
  ]);
  return { categories, accounts, vendors };
}

export async function createExpense(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = expenseSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('expenses')
      .insert({ ...parsed.data, organization_id: profile.organization_id, entered_by: profile.id, created_by: profile.id, updated_by: profile.id, status: 'submitted' })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/finance/expenses');
    if (parsed.data.project_id) revalidatePath(`/projects/${parsed.data.project_id}`);
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not record expense.');
  }
}

export async function approveExpense(id: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_approve_expense', { p_expense_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/finance/expenses');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not approve expense.');
  }
}

export async function markExpensePaid(id: string, accountId: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_mark_expense_paid', { p_expense_id: id, p_account_id: accountId, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/finance/expenses');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not mark expense paid.');
  }
}

export async function rejectExpense(id: string, reason: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_reject_expense', { p_expense_id: id, p_reason: reason, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/finance/expenses');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not reject expense.');
  }
}

export async function reverseExpense(id: string, reason: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_reverse_expense', { p_expense_id: id, p_reason: reason, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/finance/expenses');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not reverse expense.');
  }
}

export async function createExpenseCategory(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = expenseCategorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Name is required.' };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('expense_categories')
      .insert({ ...parsed.data, organization_id: profile.organization_id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/finance/expenses');
    revalidatePath('/settings');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create category.');
  }
}

export async function createFinancialAccount(raw: unknown): Promise<ActionResult> {
  const parsed = financialAccountSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('financial_accounts').insert({
      ...parsed.data,
      organization_id: profile.organization_id,
      current_balance: parsed.data.opening_balance,
      created_by: profile.id,
    });
    if (error) throw error;
    revalidatePath('/finance/accounts');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not create account.');
  }
}

export async function transferFunds(fromAccountId: string, toAccountId: string, amount: number, notes: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_transfer_funds', {
      p_organization_id: profile.organization_id,
      p_from_account_id: fromAccountId,
      p_to_account_id: toAccountId,
      p_amount: amount,
      p_date: new Date().toISOString().slice(0, 10),
      p_notes: notes,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/finance/accounts');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not transfer funds.');
  }
}

/**
 * Company money earmarked for a project's budget — an internal transfer,
 * never an expense (spec: "internal transfers between company accounts
 * and project budgets must never be recorded as expenses"). Feeds
 * v_project_financials.company_allocation directly.
 */
export async function allocateProjectFunding(
  projectId: string, accountId: string | null, amount: number, date: string, notes: string | null
): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_allocate_project_funding', {
      p_organization_id: profile.organization_id,
      p_project_id: projectId,
      p_account_id: accountId,
      p_amount: amount,
      p_date: date || null,
      p_notes: notes,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/projects/${projectId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not allocate funds to this project.');
  }
}
