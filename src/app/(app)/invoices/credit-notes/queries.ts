import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { CreditNote, CreditNoteItem } from '@/lib/types/database';

const SORTABLE = new Set(['credit_note_date', 'grand_total', 'status', 'credit_note_number']);

export type CreditNoteWithRelations = CreditNote & { customer_name: string; invoice_number: string };

export async function listCreditNotes(organizationId: string, params: TableQueryParams & { status?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from('credit_notes')
    .select('*, customers(display_name), invoices(invoice_number)', { count: 'exact' })
    .eq('organization_id', organizationId);

  if (params.status) query = query.eq('status', params.status);
  if (params.q) query = query.ilike('credit_note_number', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { customers, invoices, ...cn } = row;
    return { ...cn, customer_name: customers?.display_name ?? '—', invoice_number: invoices?.invoice_number ?? '—' } as CreditNoteWithRelations;
  });
  return { rows, totalCount: count ?? 0 };
}

export async function getCreditNote(id: string): Promise<CreditNoteWithRelations | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('credit_notes')
    .select('*, customers(display_name), invoices(invoice_number, balance_due, grand_total)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const { customers, invoices, ...cn } = data as any;
  return {
    ...cn,
    customer_name: customers?.display_name ?? '—',
    invoice_number: invoices?.invoice_number ?? '—',
  };
}

export async function listCreditNoteItems(creditNoteId: string): Promise<CreditNoteItem[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('credit_note_items').select('*').eq('credit_note_id', creditNoteId).order('id');
  return (data ?? []) as CreditNoteItem[];
}

/**
 * Invoices a credit note can be raised against. A draft invoice has never
 * been sent to the customer (nothing to correct yet — fn_issue_credit_note
 * also blocks this server-side) and a cancelled invoice is already void, so
 * both are excluded from the picker up front rather than letting the user
 * pick one and only find out from the RPC's error.
 */
export async function listEligibleInvoicesForCreditNote(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('invoices')
    .select('id, invoice_number, grand_total, balance_due, status, customer_id, customers(display_name)')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .not('status', 'in', '(draft,cancelled)')
    .order('invoice_date', { ascending: false });
  return (data ?? []).map((row: any) => {
    const { customers, ...inv } = row;
    return { ...inv, customer_name: customers?.display_name ?? '—' };
  });
}
