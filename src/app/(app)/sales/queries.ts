import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import { KANBAN_STAGES } from '@/lib/validation/lead';
import type { Lead, SalesActivity } from '@/lib/types/database';

const SORTABLE = new Set(['company_name', 'created_at', 'estimated_value', 'stage', 'next_follow_up_date']);

export type LeadWithAssignee = Lead & { assignee_name: string | null };

/** Kanban board: every open-pipeline lead (won/lost are closed and live in the list view's history filter), oldest-first within a column so the stalest lead surfaces first. */
export async function listLeadsForKanban(organizationId: string): Promise<LeadWithAssignee[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('leads')
    // leads has three FKs into profiles (assigned_to, created_by,
    // updated_by), so the embed needs the `!column` hint — the bare
    // table name alone would be ambiguous to PostgREST.
    .select('*, assignee:profiles!assigned_to(display_name)')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .in('stage', KANBAN_STAGES as unknown as string[])
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row: any) => {
    const { assignee, ...lead } = row;
    return { ...lead, assignee_name: assignee?.display_name ?? null } as LeadWithAssignee;
  });
}

export async function listLeads(organizationId: string, params: TableQueryParams & { stage?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from('leads')
    .select('*, assignee:profiles!assigned_to(display_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.stage) query = query.eq('stage', params.stage);
  if (params.q) {
    query = query.or(`company_name.ilike.%${params.q}%,contact_person.ilike.%${params.q}%,phone.ilike.%${params.q}%`);
  }

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { assignee, ...lead } = row;
    return { ...lead, assignee_name: assignee?.display_name ?? null } as LeadWithAssignee;
  });
  return { rows, totalCount: count ?? 0 };
}

/** Simple ilike match on lead company names plus a check against existing customers, so the duplicate warning also catches a lead for a company that was already converted under a prior lead. */
export async function findPossibleDuplicateLeads(organizationId: string, name: string) {
  if (!name || name.trim().length < 3) return { leads: [], customers: [] };
  const supabase = await createClient();
  const term = name.trim();

  const [leadsRes, customersRes] = await Promise.all([
    supabase
      .from('leads')
      .select('id, company_name, stage')
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .ilike('company_name', `%${term}%`)
      .limit(5),
    supabase
      .from('customers')
      .select('id, display_name')
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .ilike('display_name', `%${term}%`)
      .limit(5),
  ]);

  return { leads: leadsRes.data ?? [], customers: customersRes.data ?? [] };
}

export async function getLead(id: string): Promise<LeadWithAssignee | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('leads')
    .select('*, assignee:profiles!assigned_to(display_name)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const { assignee, ...lead } = data as any;
  return { ...lead, assignee_name: assignee?.display_name ?? null };
}

export async function listLeadActivities(leadId: string): Promise<(SalesActivity & { created_by_name: string | null })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('sales_activities')
    .select('*, creator:profiles!created_by(display_name)')
    .eq('lead_id', leadId)
    .order('activity_date', { ascending: false });
  return (data ?? []).map((row: any) => {
    const { creator, ...activity } = row;
    return { ...activity, created_by_name: creator?.display_name ?? null };
  });
}

export async function listAssignableUsers(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name')
    .eq('organization_id', organizationId)
    .eq('is_active', true)
    .order('display_name');
  return data ?? [];
}

export async function getSalesPipelineSummary(organizationId: string) {
  const supabase = await createClient();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [openRes, overdueRes, wonRes, lostRes] = await Promise.all([
    supabase
      .from('leads')
      .select('estimated_value')
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .in('stage', KANBAN_STAGES as unknown as string[]),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .in('stage', KANBAN_STAGES as unknown as string[])
      .lt('next_follow_up_date', new Date().toISOString().slice(0, 10)),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('stage', 'won')
      .gte('updated_at', monthStart.toISOString()),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('stage', 'lost')
      .gte('updated_at', monthStart.toISOString()),
  ]);

  const openLeads = openRes.data ?? [];
  const openValue = openLeads.reduce((sum, l) => sum + (l.estimated_value ?? 0), 0);

  return {
    openCount: openLeads.length,
    openValue,
    overdueFollowUps: overdueRes.count ?? 0,
    wonThisMonth: wonRes.count ?? 0,
    lostThisMonth: lostRes.count ?? 0,
  };
}

/** Powers the "convert to customer" flow's project step — a minimal project list to link a won lead to an existing draft/upcoming project instead of always creating a new one. */
export async function listOpenProjectsForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('id, project_code, project_name, status')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  return data ?? [];
}
