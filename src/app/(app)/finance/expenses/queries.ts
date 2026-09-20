import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Expense, ExpenseCategory, FinancialAccount } from '@/lib/types/database';

export async function listExpenses(
  organizationId: string,
  params: TableQueryParams,
  filters: { status?: string; projectId?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('expenses')
    // expense_categories needs an explicit FK hint (!expenses_category_id_fkey) because
    // expenses has two FKs into expense_categories — category_id and subcategory_id.
    // Without the hint PostgREST returns a PGRST201 "more than one relationship was
    // found" error and the whole Expenses page crashes.
    .select('*, expense_categories!expenses_category_id_fkey(name), projects(project_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.ilike('description', `%${params.q}%`);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.projectId) query = query.eq('project_id', filters.projectId);

  query = query.order('expense_date', { ascending: false }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => ({
    ...row,
    category_name: row.expense_categories?.name ?? '—',
    project_name: row.projects?.project_name ?? null,
  }));
  return { rows: rows as (Expense & { category_name: string; project_name: string | null })[], totalCount: count ?? 0 };
}

export async function listExpenseCategories(organizationId: string): Promise<ExpenseCategory[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('expense_categories')
    .select('*')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .order('name');
  return (data ?? []) as ExpenseCategory[];
}

export async function listFinancialAccounts(organizationId: string): Promise<FinancialAccount[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('financial_accounts')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('is_active', true)
    .order('name');
  return (data ?? []) as FinancialAccount[];
}

export async function listVendorsForSelect(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('vendors')
    .select('id, display_name')
    .eq('organization_id', organizationId)
    .eq('status', 'active')
    .is('archived_at', null)
    .order('display_name');
  return data ?? [];
}
