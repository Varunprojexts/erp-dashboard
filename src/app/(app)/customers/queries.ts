import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Customer, CustomerContact } from '@/lib/types/database';

const SORTABLE = new Set(['display_name', 'created_at', 'opening_balance', 'status']);

export async function listCustomers(organizationId: string, params: TableQueryParams) {
  const supabase = await createClient();
  let query = supabase
    .from('customers')
    .select('*', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) {
    query = query.or(`display_name.ilike.%${params.q}%,legal_name.ilike.%${params.q}%,gstin.ilike.%${params.q}%`);
  }

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as Customer[], totalCount: count ?? 0 };
}

/**
 * Spec requires duplicate-customer detection. A trigram similarity check
 * (idx_customers_name_trgm, added in 0002) is more useful than exact-match
 * for real-world data entry ("Tata Projects" vs "Tata Projects Ltd").
 */
export async function findPossibleDuplicates(organizationId: string, name: string, gstin?: string | null) {
  if (!name || name.trim().length < 3) return [];
  const supabase = await createClient();

  const byName = await supabase
    .from('customers')
    .select('id, display_name, legal_name, gstin')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .ilike('display_name', `%${name.trim()}%`)
    .limit(5);

  const results = new Map<string, { id: string; display_name: string; legal_name: string; gstin: string | null }>();
  for (const row of byName.data ?? []) results.set(row.id, row);

  if (gstin) {
    const byGstin = await supabase
      .from('customers')
      .select('id, display_name, legal_name, gstin')
      .eq('organization_id', organizationId)
      .eq('gstin', gstin)
      .is('archived_at', null)
      .limit(5);
    for (const row of byGstin.data ?? []) results.set(row.id, row);
  }

  return Array.from(results.values());
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('customers').select('*').eq('id', id).maybeSingle();
  return (data as Customer) ?? null;
}

export async function listCustomerContacts(customerId: string): Promise<CustomerContact[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customer_contacts')
    .select('*')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('is_primary', { ascending: false });
  return (data ?? []) as CustomerContact[];
}

export async function listCustomerProjects(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('id, project_code, project_name, status, contract_value_excl_gst')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  return data ?? [];
}

/** Lightweight picker list for quotation/invoice/payment/advance forms elsewhere — active customers only, name + GST fields needed to prefill a document header. */
export async function listCustomersForSelect(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customers')
    .select('id, display_name, gstin, billing_address_line1, billing_city, billing_state, billing_pincode')
    .eq('organization_id', organizationId)
    .eq('status', 'active')
    .is('archived_at', null)
    .order('display_name');
  return data ?? [];
}

export async function getCustomerReceivables(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('v_customer_receivables').select('*').eq('customer_id', customerId).maybeSingle();
  return data;
}
