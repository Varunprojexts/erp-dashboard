import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { CustomerAdvance, AdvanceApplication } from '@/lib/types/database';

const SORTABLE = new Set(['advance_date', 'amount', 'balance', 'status']);

export type AdvanceWithCustomer = CustomerAdvance & { customer_name: string; project_name: string | null };

export async function listAdvances(organizationId: string, params: TableQueryParams & { status?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from('customer_advances')
    .select('*, customers(display_name), projects(project_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.status) query = query.eq('status', params.status);
  if (params.q) query = query.ilike('reference_number', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { customers, projects, ...a } = row;
    return { ...a, customer_name: customers?.display_name ?? '—', project_name: projects?.project_name ?? null } as AdvanceWithCustomer;
  });
  return { rows, totalCount: count ?? 0 };
}

export async function getAdvance(id: string): Promise<AdvanceWithCustomer | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customer_advances')
    .select('*, customers(display_name), projects(project_name)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const { customers, projects, ...a } = data as any;
  return { ...a, customer_name: customers?.display_name ?? '—', project_name: projects?.project_name ?? null };
}

export async function listAdvanceApplications(advanceId: string): Promise<(AdvanceApplication & { invoice_number: string })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('advance_applications')
    .select('*, invoices(invoice_number)')
    .eq('customer_advance_id', advanceId);
  return (data ?? []).map((row: any) => {
    const { invoices, ...a } = row;
    return { ...a, invoice_number: invoices?.invoice_number ?? '—' };
  });
}

export async function listAdvancesForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customer_advances')
    .select('id, advance_date, amount, balance, status')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('advance_date', { ascending: false });
  return data ?? [];
}

/** Active advances for a customer with balance left to apply — powers the "apply to invoice" picker on an invoice's own page too. */
export async function listActiveAdvancesForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customer_advances')
    .select('id, advance_date, amount, balance, reference_number')
    .eq('customer_id', customerId)
    .eq('status', 'active')
    .gt('balance', 0)
    .order('advance_date', { ascending: true });
  return data ?? [];
}
