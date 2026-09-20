'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { recurringExpenseTemplateSchema } from '@/lib/validation/expense';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listExpenseCategories } from '../queries';
import { listActiveProjectsForSelect } from '@/app/(app)/attendance/queries';

export async function getRecurringTemplateFormOptions() {
  const { profile } = await getCurrentProfile();
  const [categories, projects] = await Promise.all([
    listExpenseCategories(profile.organization_id),
    listActiveProjectsForSelect(profile.organization_id),
  ]);
  return { categories, projects };
}

export async function createRecurringExpenseTemplate(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = recurringExpenseTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('recurring_expense_templates')
      .insert({ ...parsed.data, organization_id: profile.organization_id, created_by: profile.id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/finance/expenses/recurring');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create the recurring expense template.');
  }
}

/**
 * A scheduled recurring item is not a paid expense until a human confirms
 * it (spec section 9: "A scheduled item is not a paid expense until
 * confirmed."). fn_confirm_recurring_expense (0012) inserts the real
 * expenses row (status 'submitted', so it still goes through the normal
 * approve/mark-paid flow) and advances the template's next_due_date.
 */
export async function confirmRecurringExpense(templateId: string): Promise<ActionResult<{ expenseId: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_confirm_recurring_expense', {
      p_template_id: templateId,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/finance/expenses/recurring');
    revalidatePath('/finance/expenses');
    return actionOk({ expenseId: data as string });
  } catch (error) {
    return actionError(error, 'Could not confirm this recurring expense.');
  }
}

export async function setRecurringTemplateActive(templateId: string, isActive: boolean): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('recurring_expense_templates').update({ is_active: isActive }).eq('id', templateId);
    if (error) throw error;
    revalidatePath('/finance/expenses/recurring');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update this template.');
  }
}
