import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Vendor, PurchaseOrder, PurchaseOrderItem, PurchaseReceipt } from '@/lib/types/database';

const VENDOR_SORTABLE = new Set(['display_name', 'created_at']);
const PO_SORTABLE = new Set(['po_date', 'grand_total', 'created_at']);

export async function listVendors(organizationId: string, params: TableQueryParams, filters: { status?: string } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from('vendors')
    .select('*', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.or(`display_name.ilike.%${params.q}%,legal_name.ilike.%${params.q}%,gstin.ilike.%${params.q}%`);
  if (filters.status) query = query.eq('status', filters.status);

  const sortColumn = params.sort && VENDOR_SORTABLE.has(params.sort) ? params.sort : 'display_name';
  query = query.order(sortColumn, { ascending: params.dir !== 'desc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as Vendor[], totalCount: count ?? 0 };
}

export async function getVendor(id: string): Promise<Vendor | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('vendors').select('*').eq('id', id).maybeSingle();
  return (data as Vendor) ?? null;
}

export async function listVendorPurchaseOrders(vendorId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('purchase_orders')
    .select('*')
    .eq('vendor_id', vendorId)
    .is('archived_at', null)
    .order('po_date', { ascending: false });
  return (data ?? []) as PurchaseOrder[];
}

export async function listPurchaseOrders(
  organizationId: string,
  params: TableQueryParams,
  filters: { status?: string; vendorId?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('purchase_orders')
    .select('*, vendors(display_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.or(`po_number.ilike.%${params.q}%,notes.ilike.%${params.q}%`);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.vendorId) query = query.eq('vendor_id', filters.vendorId);

  const sortColumn = params.sort && PO_SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => ({ ...row, vendor_name: row.vendors?.display_name ?? 'Unknown vendor' }));
  return { rows: rows as (PurchaseOrder & { vendor_name: string })[], totalCount: count ?? 0 };
}

export async function getPurchaseOrder(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('purchase_orders')
    .select('*, vendors(display_name, gstin, payment_terms_days), projects(project_name, project_code)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const row = data as any;
  return {
    ...(row as PurchaseOrder),
    vendor_name: row.vendors?.display_name ?? 'Unknown vendor',
    vendor_gstin: row.vendors?.gstin ?? null,
    vendor_payment_terms_days: row.vendors?.payment_terms_days ?? null,
    project_name: row.projects?.project_name ?? null,
    project_code: row.projects?.project_code ?? null,
  };
}

export async function listPurchaseOrderItems(poId: string): Promise<PurchaseOrderItem[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('purchase_order_items').select('*').eq('purchase_order_id', poId).order('id');
  return (data ?? []) as PurchaseOrderItem[];
}

export async function listPurchaseReceipts(poId: string): Promise<PurchaseReceipt[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('purchase_receipts').select('*').eq('purchase_order_id', poId).order('receipt_date', { ascending: false });
  return (data ?? []) as PurchaseReceipt[];
}

export async function listVendorOptionsForOrg(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('vendors')
    .select('id, display_name')
    .eq('organization_id', organizationId)
    .eq('status', 'active')
    .is('archived_at', null)
    .order('display_name')
    .limit(300);
  return data ?? [];
}

export async function listInventoryItemOptions(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('inventory_items')
    .select('id, name, item_code, unit')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .order('name')
    .limit(500);
  return data ?? [];
}
