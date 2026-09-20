import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Project, ProjectAssignment, ProjectFinancials, Expense, ProjectMilestone } from '@/lib/types/database';

const SORTABLE = new Set(['project_name', 'created_at', 'contract_value_excl_gst', 'status', 'start_date']);

export async function listProjects(
  organizationId: string,
  params: TableQueryParams,
  filters: { status?: string; customerId?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('projects')
    .select('*, customers(display_name)', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.or(`project_name.ilike.%${params.q}%,project_code.ilike.%${params.q}%`);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.customerId) query = query.eq('customer_id', filters.customerId);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => ({ ...row, customer_name: row.customers?.display_name }));
  return { rows: rows as (Project & { customer_name?: string })[], totalCount: count ?? 0 };
}

export async function getProject(id: string): Promise<Project | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  return (data as Project) ?? null;
}

export async function getProjectFinancials(id: string): Promise<ProjectFinancials | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('v_project_financials').select('*').eq('project_id', id).maybeSingle();
  return (data as ProjectFinancials) ?? null;
}

export async function listProjectAssignments(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('project_assignments')
    // employees needs an explicit FK hint (!project_assignments_employee_id_fkey) because
    // project_assignments has two FKs into employees — employee_id (who's assigned) and
    // supervisor_employee_id. Without the hint PostgREST returns a PGRST201 "more than one
    // relationship was found" error and this tab crashes.
    .select('*, employees!project_assignments_employee_id_fkey(full_name, employee_code, trade)')
    .eq('project_id', projectId)
    .order('status', { ascending: true })
    .order('start_date', { ascending: false });

  return (data ?? []).map((row: any) => ({
    ...row,
    employee_name: row.employees?.full_name ?? 'Unknown',
    employee_code: row.employees?.employee_code ?? '',
  })) as (ProjectAssignment & { employee_name: string; employee_code: string })[];
}

export async function listProjectExpenses(projectId: string, limit = 25) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('expenses')
    // expense_categories needs an explicit FK hint (!expenses_category_id_fkey) — expenses
    // has two FKs into expense_categories (category_id, subcategory_id), so an unqualified
    // embed is ambiguous and PostgREST returns a PGRST201 error.
    .select('*, expense_categories!expenses_category_id_fkey(name)')
    .eq('project_id', projectId)
    .is('archived_at', null)
    .order('expense_date', { ascending: false })
    .limit(limit);
  return (data ?? []).map((row: any) => ({ ...row, category_name: row.expense_categories?.name ?? '—' })) as (Expense & { category_name: string })[];
}

export async function listProjectMilestones(projectId: string): Promise<ProjectMilestone[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('project_milestones').select('*').eq('project_id', projectId).order('sequence');
  return (data ?? []) as ProjectMilestone[];
}

export async function listProjectInventoryMovements(projectId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('inventory_movements')
    .select('*, inventory_items(name, item_code, unit)')
    .eq('project_id', projectId)
    .order('movement_date', { ascending: false })
    .limit(limit);
  return (data ?? []).map((row: any) => ({
    ...row,
    item_name: row.inventory_items?.name ?? 'Unknown item',
    item_code: row.inventory_items?.item_code ?? '',
    item_unit: row.inventory_items?.unit ?? '',
  }));
}

export async function listProjectQuotationsInvoices(projectId: string) {
  const supabase = await createClient();
  const [quotations, invoices] = await Promise.all([
    supabase.from('quotations').select('id, quotation_number, status, grand_total, quotation_date').eq('project_id', projectId).order('quotation_date', { ascending: false }),
    supabase.from('invoices').select('id, invoice_number, status, grand_total, balance_due, invoice_date').eq('project_id', projectId).order('invoice_date', { ascending: false }),
  ]);
  return { quotations: quotations.data ?? [], invoices: invoices.data ?? [] };
}

export async function listActiveCustomersForSelect(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('customers')
    .select('id, display_name')
    .eq('organization_id', organizationId)
    .eq('status', 'active')
    .is('archived_at', null)
    .order('display_name')
    .limit(300);
  return data ?? [];
}

export async function listAvailableEmployeesForSelect(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('employees')
    .select('id, full_name, employee_code, trade, wage_method, base_rate')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .in('status', ['available', 'active', 'on_project'])
    .order('full_name')
    .limit(500);
  return data ?? [];
}

/** Every other non-archived project, for the "transfer to" select on a worker's current assignment — excludes the project the worker is being transferred out of. */
export async function listOtherProjectsForSelect(organizationId: string, excludeProjectId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('id, project_name, project_code')
    .eq('organization_id', organizationId)
    .neq('id', excludeProjectId)
    .is('archived_at', null)
    .not('status', 'in', '(cancelled)')
    .order('project_name')
    .limit(300);
  return data ?? [];
}

export async function getNextProjectCode(organizationId: string): Promise<string> {
  const supabase = await createClient();
  const { data: settings } = await supabase
    .from('company_settings')
    .select('project_code_prefix')
    .eq('organization_id', organizationId)
    .single();
  const { count } = await supabase.from('projects').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId);
  return `${settings?.project_code_prefix ?? 'PRJ'}-${String((count ?? 0) + 1).padStart(4, '0')}`;
}
