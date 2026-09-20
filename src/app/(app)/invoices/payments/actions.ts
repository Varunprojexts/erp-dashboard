'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { paymentSchema } from '@/lib/validation/payment';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listFinancialAccounts } from '@/app/(app)/finance/expenses/queries';
import { listOpenInvoicesForCustomer } from '../queries';

export async function getPaymentFormOptions() {
  const { profile } = await getCurrentProfile();
  const accounts = await listFinancialAccounts(profile.organization_id);
  return { accounts: accounts.map((a) => ({ id: a.id, name: a.name })) };
}

export async function getOpenInvoicesForCustomer(customerId: string) {
  return listOpenInvoicesForCustomer(customerId);
}

export async function recordPayment(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = paymentSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { allocations, ...header } = parsed.data;

    const { data, error } = await supabase.rpc('fn_record_payment', {
      p_organization_id: profile.organization_id,
      p_customer_id: header.customer_id,
      p_payment_date: header.payment_date,
      p_amount: header.amount,
      p_method: header.payment_method,
      p_account_id: header.financial_account_id || null,
      p_reference: header.reference_number || null,
      p_notes: header.notes || null,
      p_allocations: allocations,
      p_actor: profile.id,
    });
    if (error) throw error;

    revalidatePath('/invoices/payments');
    revalidatePath('/invoices');
    return actionOk({ id: data as string });
  } catch (error) {
    return actionError(error, 'Could not record this payment.');
  }
}
