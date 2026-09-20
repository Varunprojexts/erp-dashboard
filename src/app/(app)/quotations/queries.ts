import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Quotation, QuotationItem } from '@/lib/types/database';

const SORTABLE = new Set(['quotation_number', 'quotation_date', 'grand_total', 'status']);

export type QuotationWithRelations = Quotation & { customer_name: string; project_name: string | null; project_code: string | null };

export async function listQuotations(organizationId: string, params: TableQueryParams & { status?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from('quotations')
    // `projects` is embedded with an explicit FK hint (!quotations_project_id_fkey) because
    // quotations has *two* foreign keys into projects — project_id (this quotation's project)
    // and converted_project_id (set once the quotation converts to a project). Without the
    // hint, PostgREST can't tell which relationship to use and returns a PGRST201
    // "more than one relationship was found" error, which crashed this whole page.
    .select('*, customers(display_name), projects!quotations_project_id_fkey(project_name, project_code)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.status) query = query.eq('status', params.status);
  if (params.q) query = query.ilike('quotation_number', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { customers, projects, ...q } = row;
    return { ...q, customer_name: customers?.display_name ?? '—', project_name: projects?.project_name ?? null, project_code: projects?.project_code ?? null } as QuotationWithRelations;
  });
  return { rows, totalCount: count ?? 0 };
}

export async function getQuotation(id: string): Promise<QuotationWithRelations | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('quotations')
    // See the note in listQuotations above — explicit FK hint needed here too.
    .select('*, customers(display_name, gstin, billing_address_line1, billing_city, billing_state), projects!quotations_project_id_fkey(project_name, project_code)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const { customers, projects, ...q } = data as any;
  return { ...q, customer_name: customers?.display_name ?? '—', customer_gstin: customers?.gstin ?? null, project_name: projects?.project_name ?? null, project_code: projects?.project_code ?? null } as any;
}

export async function listQuotationItems(quotationId: string): Promise<QuotationItem[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('quotation_items').select('*').eq('quotation_id', quotationId).order('sr_no');
  return (data ?? []) as QuotationItem[];
}

/** Projects belonging to the given customer, with the fields a quotation/invoice header needs (place of supply drives GST type at invoice stage). */
export async function listCustomerProjectsForDocuments(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('id, project_name, project_code, place_of_supply_state, gst_rate')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  return data ?? [];
}

export async function listQuotationsForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('quotations')
    .select('id, quotation_number, status, grand_total, quotation_date')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('quotation_date', { ascending: false });
  return data ?? [];
}
