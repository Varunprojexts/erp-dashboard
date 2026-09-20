import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { InventoryItem, InventoryMovement } from '@/lib/types/database';

const SORTABLE = new Set(['name', 'item_code', 'quantity_on_hand', 'created_at']);

export async function listInventoryItems(
  organizationId: string,
  params: TableQueryParams,
  filters: { itemType?: string; lowStockOnly?: boolean } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('inventory_items')
    .select('*', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) {
    query = query.or(`name.ilike.%${params.q}%,item_code.ilike.%${params.q}%,category.ilike.%${params.q}%,brand_model.ilike.%${params.q}%`);
  }
  if (filters.itemType) query = query.eq('item_type', filters.itemType);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'name';
  query = query.order(sortColumn, { ascending: params.dir !== 'desc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  let rows = (data ?? []) as InventoryItem[];
  if (filters.lowStockOnly) {
    rows = rows.filter((r) => r.quantity_on_hand - r.quantity_issued <= r.reorder_level);
  }
  return { rows, totalCount: count ?? 0 };
}

export async function getInventoryItem(id: string): Promise<InventoryItem | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('inventory_items').select('*').eq('id', id).maybeSingle();
  return (data as InventoryItem) ?? null;
}

export async function listItemMovements(itemId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('inventory_movements')
    .select('*, projects(project_name, project_code), employees(full_name, employee_code)')
    .eq('inventory_item_id', itemId)
    .order('movement_date', { ascending: false })
    .order('created_at', { ascending: false });

  return (data ?? []).map((row: any) => ({
    ...row,
    project_name: row.projects?.project_name ?? null,
    project_code: row.projects?.project_code ?? null,
    employee_name: row.employees?.full_name ?? null,
    employee_code: row.employees?.employee_code ?? null,
  })) as (InventoryMovement & {
    project_name: string | null;
    project_code: string | null;
    employee_name: string | null;
    employee_code: string | null;
  })[];
}

export async function getItemReconciliation(itemId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('v_inventory_reconciliation').select('*').eq('inventory_item_id', itemId).maybeSingle();
  return data as {
    cached_on_hand: number;
    cached_issued: number;
    computed_on_hand: number;
    computed_issued: number;
  } | null;
}

export async function listInventorySummary(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('inventory_items')
    .select('quantity_on_hand, quantity_issued, reorder_level, purchase_price, current_value')
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  const rows = data ?? [];
  return {
    totalItems: rows.length,
    lowStock: rows.filter((r) => r.quantity_on_hand - r.quantity_issued <= r.reorder_level).length,
    totalValue: rows.reduce((sum, r) => sum + (Number(r.current_value ?? r.purchase_price ?? 0) * Number(r.quantity_on_hand ?? 0)), 0),
  };
}

export async function listVendorOptions(organizationId: string) {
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
