'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { customerSchema, customerContactSchema } from '@/lib/validation/customer';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { findPossibleDuplicates, listCustomersForSelect } from './queries';
import { toCsv } from '@/lib/csv/to-csv';
import { recordExport } from '@/lib/actions/record-export';
import type { Customer } from '@/lib/types/database';

/** Client-callable wrapper: queries.ts's findPossibleDuplicates needs a
 * server-only Supabase client and the caller's own organization_id, so it
 * can't be imported directly into the client-side form — this Server
 * Action is the bridge, scoping the search to the signed-in user's org. */
export async function checkDuplicateCustomers(name: string, gstin?: string | null) {
  const { profile } = await getCurrentProfile();
  return findPossibleDuplicates(profile.organization_id, name, gstin);
}

/** Cross-module picker used by quotations/invoices/payments/advances forms. */
export async function getCustomerOptions() {
  const { profile } = await getCurrentProfile();
  return listCustomersForSelect(profile.organization_id);
}

/** Exports every non-archived customer for this org — the whole module's data, not just whatever page/search the DataTable currently shows. */
export async function exportCustomersCsv(): Promise<ActionResult<{ csv: string; filename: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('organization_id', profile.organization_id)
      .is('archived_at', null)
      .order('display_name');
    if (error) throw error;
    const csv = toCsv((data ?? []) as Customer[], [
      { header: 'Display name', value: (r) => r.display_name },
      { header: 'Legal name', value: (r) => r.legal_name },
      { header: 'Status', value: (r) => r.status },
      { header: 'GSTIN', value: (r) => r.gstin },
      { header: 'PAN', value: (r) => r.pan },
      { header: 'Billing address', value: (r) => [r.billing_address_line1, r.billing_city, r.billing_state, r.billing_pincode].filter(Boolean).join(', ') },
      { header: 'Payment terms (days)', value: (r) => r.payment_terms_days },
      { header: 'Credit period (days)', value: (r) => r.credit_period_days },
      { header: 'Opening balance', value: (r) => r.opening_balance },
    ]);
    await recordExport(profile.organization_id, profile.id, 'customers');
    return actionOk({ csv, filename: 'customers.csv' });
  } catch (error) {
    return actionError(error, 'Could not export customers.');
  }
}

export async function createCustomer(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = customerSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('customers')
      .insert({ ...parsed.data, organization_id: profile.organization_id, created_by: profile.id, updated_by: profile.id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/customers');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create customer.');
  }
}

export async function updateCustomer(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = customerSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase
      .from('customers')
      .update({ ...parsed.data, updated_by: profile.id })
      .eq('id', id);
    if (error) throw error;
    revalidatePath('/customers');
    revalidatePath(`/customers/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update customer.');
  }
}

export async function archiveCustomer(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('customers').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/customers');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive customer. It may have active projects or invoices.');
  }
}

export async function createCustomerContact(raw: unknown): Promise<ActionResult> {
  const parsed = customerContactSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase
      .from('customer_contacts')
      .insert({ ...parsed.data, organization_id: profile.organization_id });
    if (error) throw error;
    revalidatePath(`/customers/${parsed.data.customer_id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not add contact.');
  }
}

export async function archiveCustomerContact(id: string, customerId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from('customer_contacts')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
    revalidatePath(`/customers/${customerId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not remove contact.');
  }
}
