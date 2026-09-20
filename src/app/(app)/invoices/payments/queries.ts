import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Payment, PaymentAllocation } from '@/lib/types/database';

const SORTABLE = new Set(['payment_date', 'amount', 'created_at']);

export type PaymentWithCustomer = Payment & { customer_name: string };

export async function listPayments(organizationId: string, params: TableQueryParams) {
  const supabase = await createClient();
  let query = supabase
    .from('payments')
    .select('*, customers(display_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.ilike('reference_number', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { customers, ...p } = row;
    return { ...p, customer_name: customers?.display_name ?? '—' } as PaymentWithCustomer;
  });
  return { rows, totalCount: count ?? 0 };
}

export async function getPayment(id: string): Promise<PaymentWithCustomer | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('payments').select('*, customers(display_name)').eq('id', id).maybeSingle();
  if (!data) return null;
  const { customers, ...p } = data as any;
  return { ...p, customer_name: customers?.display_name ?? '—' };
}

export async function listPaymentAllocations(paymentId: string): Promise<(PaymentAllocation & { invoice_number: string })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('payment_allocations')
    .select('*, invoices(invoice_number)')
    .eq('payment_id', paymentId);
  return (data ?? []).map((row: any) => {
    const { invoices, ...a } = row;
    return { ...a, invoice_number: invoices?.invoice_number ?? '—' };
  });
}
