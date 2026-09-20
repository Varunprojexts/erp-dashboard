'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { leadSchema, salesActivitySchema, markLeadLostSchema, LEAD_STAGES } from '@/lib/validation/lead';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { findPossibleDuplicateLeads, listAssignableUsers, listOpenProjectsForCustomer } from './queries';

export async function getLeadFormOptions() {
  const { profile } = await getCurrentProfile();
  const users = await listAssignableUsers(profile.organization_id);
  return { users };
}

/** Client-callable wrapper around queries.ts's org-scoped duplicate search (same bridge pattern as customers/actions.ts's checkDuplicateCustomers). */
export async function checkDuplicateLeads(name: string) {
  const { profile } = await getCurrentProfile();
  return findPossibleDuplicateLeads(profile.organization_id, name);
}

export async function createLead(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = leadSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('leads')
      .insert({ ...parsed.data, organization_id: profile.organization_id, created_by: profile.id, updated_by: profile.id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/sales');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create lead.');
  }
}

export async function updateLead(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = leadSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase
      .from('leads')
      .update({ ...parsed.data, updated_by: profile.id })
      .eq('id', id);
    if (error) throw error;
    revalidatePath('/sales');
    revalidatePath(`/sales/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update lead.');
  }
}

/** Kanban drag / stage-selector move — a lighter update than the full edit form, used by the board and the detail page's stage picker alike. */
export async function moveLeadStage(id: string, stage: (typeof LEAD_STAGES)[number]): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('leads').update({ stage, updated_by: profile.id }).eq('id', id);
    if (error) throw error;
    revalidatePath('/sales');
    revalidatePath(`/sales/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not move lead.');
  }
}

export async function archiveLead(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('leads').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/sales');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive lead.');
  }
}

/** Creates the customer (+ primary contact) record from the lead's own fields. Safe to call again for the same lead — the RPC always inserts a fresh customer, so the UI only offers this while leads.converted_customer_id is still null. */
export async function convertLeadToCustomer(leadId: string): Promise<ActionResult<{ customerId: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_convert_lead_to_customer', { p_lead_id: leadId, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/sales');
    revalidatePath(`/sales/${leadId}`);
    revalidatePath('/customers');
    return actionOk({ customerId: data as string });
  } catch (error) {
    return actionError(error, 'Could not convert this lead to a customer.');
  }
}

export async function getCustomerProjectsForLead(customerId: string) {
  return listOpenProjectsForCustomer(customerId);
}

/** Marks the lead won against an already-converted customer, optionally linking the project workspace created for the deal. Does not create the project itself — the Projects module owns that (spec: every won deal becomes an independent project workspace, created there so it goes through the same validation as any other project). */
export async function markLeadWon(leadId: string, customerId: string, projectId: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_mark_lead_won', {
      p_lead_id: leadId,
      p_customer_id: customerId,
      p_project_id: projectId,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/sales');
    revalidatePath(`/sales/${leadId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not mark this lead won.');
  }
}

export async function markLeadLost(leadId: string, raw: unknown): Promise<ActionResult> {
  const parsed = markLeadLostSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'A reason is required.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_mark_lead_lost', {
      p_lead_id: leadId,
      p_reason: parsed.data.reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/sales');
    revalidatePath(`/sales/${leadId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not mark this lead lost.');
  }
}

export async function createSalesActivity(raw: unknown): Promise<ActionResult> {
  const parsed = salesActivitySchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('sales_activities').insert({
      ...parsed.data,
      organization_id: profile.organization_id,
      created_by: profile.id,
    });
    if (error) throw error;
    if (parsed.data.lead_id) revalidatePath(`/sales/${parsed.data.lead_id}`);
    if (parsed.data.customer_id) revalidatePath(`/customers/${parsed.data.customer_id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not log activity.');
  }
}

export async function completeSalesActivity(id: string, leadId: string | null): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('sales_activities').update({ done: true }).eq('id', id);
    if (error) throw error;
    if (leadId) revalidatePath(`/sales/${leadId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update activity.');
  }
}
