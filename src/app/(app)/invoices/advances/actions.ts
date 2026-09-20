'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { customerAdvanceSchema, applyAdvanceSchema } from '@/lib/validation/payment';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listFinancialAccounts } from '@/app/(app)/finance/expenses/queries';
import { listActiveAdvancesForCustomer } from './queries';
import { listOpenInvoicesForCustomer } from '../queries';

export async function getAdvanceFormOptions() {
  const { profile } = await getCurrentProfile();
  const accounts = await listFinancialAccounts(profile.organization_id);
  return { accounts: accounts.map((a) => ({ id: a.id, name: a.name })) };
}

export async function getActiveAdvancesForCustomer(customerId: string) {
  return listActiveAdvancesForCustomer(customerId);
}

export async function getOpenInvoicesForAdvance(customerId: string) {
  return listOpenInvoicesForCustomer(customerId);
}

export async function recordCustomerAdvance(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = customerAdvanceSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_record_customer_advance', {
      p_organization_id: profile.organization_id,
      p_customer_id: parsed.data.customer_id,
      p_project_id: parsed.data.project_id || null,
      p_date: parsed.data.advance_date,
      p_amount: parsed.data.amount,
      p_method: parsed.data.payment_method,
      p_account_id: parsed.data.financial_account_id || null,
      p_reference: parsed.data.reference_number || null,
      p_notes: parsed.data.notes || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/invoices/advances');
    return actionOk({ id: data as string });
  } catch (error) {
    return actionError(error, 'Could not record this advance.');
  }
}

export async function applyAdvanceToInvoice(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = applyAdvanceSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_apply_advance', {
      p_advance_id: parsed.data.advance_id,
      p_invoice_id: parsed.data.invoice_id,
      p_amount: parsed.data.amount,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/invoices/advances');
    revalidatePath(`/invoices/advances/${parsed.data.advance_id}`);
    revalidatePath('/invoices');
    revalidatePath(`/invoices/${parsed.data.invoice_id}`);
    return actionOk({ id: data as string });
  } catch (error) {
    return actionError(error, 'Could not apply this advance to the invoice.');
  }
}
