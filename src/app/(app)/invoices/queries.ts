import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Invoice, InvoiceItem } from '@/lib/types/database';

const SORTABLE = new Set(['invoice_number', 'invoice_date', 'grand_total', 'balance_due', 'status', 'due_date']);

export type InvoiceWithRelations = Invoice & { customer_name: string; project_name: string | null; project_code: string | null };

export async function listInvoices(organizationId: string, params: TableQueryParams & { status?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from('invoices')
    .select('*, customers(display_name), projects(project_name, project_code)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.status) query = query.eq('status', params.status);
  if (params.q) query = query.ilike('invoice_number', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { customers, projects, ...inv } = row;
    return { ...inv, customer_name: customers?.display_name ?? '—', project_name: projects?.project_name ?? null, project_code: projects?.project_code ?? null } as InvoiceWithRelations;
  });
  return { rows, totalCount: count ?? 0 };
}

export async function getInvoice(id: string): Promise<(InvoiceWithRelations & { customer_gstin_current: string | null }) | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('invoices')
    .select('*, customers(display_name, gstin), projects(project_name, project_code)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const { customers, projects, ...inv } = data as any;
  return {
    ...inv,
    customer_name: customers?.display_name ?? '—',
    customer_gstin_current: customers?.gstin ?? null,
    project_name: projects?.project_name ?? null,
    project_code: projects?.project_code ?? null,
  };
}

export async function listInvoiceItems(invoiceId: string): Promise<InvoiceItem[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('sr_no');
  return (data ?? []) as InvoiceItem[];
}

export async function listInvoicesForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('invoices')
    .select('id, invoice_number, status, grand_total, balance_due, invoice_date')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .order('invoice_date', { ascending: false });
  return data ?? [];
}

/** Invoices still owing money — for the payment-recording dialog's allocation picker (only invoices for the selected customer with balance_due > 0). */
export async function listOpenInvoicesForCustomer(customerId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('invoices')
    .select('id, invoice_number, grand_total, balance_due, due_date')
    .eq('customer_id', customerId)
    .is('archived_at', null)
    .gt('balance_due', 0)
    .in('status', ['issued', 'partially_paid', 'overdue'])
    .order('invoice_date', { ascending: true });
  return data ?? [];
}

export async function getInvoiceSummary(organizationId: string) {
  const supabase = await createClient();
  const [outstandingRes, overdueRes, draftRes] = await Promise.all([
    supabase
      .from('invoices')
      .select('balance_due')
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .in('status', ['issued', 'partially_paid', 'overdue']),
    supabase
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .eq('status', 'overdue'),
    supabase
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .eq('status', 'draft'),
  ]);
  const outstanding = (outstandingRes.data ?? []).reduce((sum, r) => sum + (r.balance_due ?? 0), 0);
  return { outstanding, overdueCount: overdueRes.count ?? 0, draftCount: draftRes.count ?? 0 };
}

export async function listCreditNotesForInvoice(invoiceId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('credit_notes')
    .select('id, credit_note_number, credit_note_date, grand_total, status, reason')
    .eq('invoice_id', invoiceId)
    .order('credit_note_date', { ascending: false });
  return data ?? [];
}
