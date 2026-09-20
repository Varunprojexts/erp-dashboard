import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Employee, ProjectAssignment, Attendance, EmployeeAdvance } from '@/lib/types/database';

const SORTABLE = new Set(['full_name', 'employee_code', 'created_at', 'base_rate', 'status']);

export async function listEmployees(
  organizationId: string,
  params: TableQueryParams,
  filters: { status?: string; trade?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('employees')
    .select('*', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) {
    query = query.or(`full_name.ilike.%${params.q}%,employee_code.ilike.%${params.q}%,trade.ilike.%${params.q}%`);
  }
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.trade) query = query.eq('trade', filters.trade);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as Employee[], totalCount: count ?? 0 };
}

export async function getEmployee(id: string): Promise<Employee | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('employees').select('*').eq('id', id).maybeSingle();
  return (data as Employee) ?? null;
}

export async function getNextEmployeeCode(organizationId: string): Promise<string> {
  const supabase = await createClient();
  const { data: settings } = await supabase
    .from('company_settings')
    .select('employee_code_prefix')
    .eq('organization_id', organizationId)
    .single();
  const prefix = settings?.employee_code_prefix ?? 'EMP';

  const { count } = await supabase
    .from('employees')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', organizationId);

  return `${prefix}-${String((count ?? 0) + 1).padStart(4, '0')}`;
}

export async function listEmployeeAssignments(employeeId: string): Promise<(ProjectAssignment & { project_name: string; project_code: string })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('project_assignments')
    .select('*, projects(project_name, project_code)')
    .eq('employee_id', employeeId)
    .order('start_date', { ascending: false });

  return (data ?? []).map((row: any) => ({
    ...row,
    project_name: row.projects?.project_name ?? 'Unknown project',
    project_code: row.projects?.project_code ?? '',
  }));
}

export async function listEmployeeAdvances(employeeId: string): Promise<EmployeeAdvance[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('employee_advances')
    .select('*')
    .eq('employee_id', employeeId)
    .order('advance_date', { ascending: false });
  return (data ?? []) as EmployeeAdvance[];
}

export async function getEmployeeAttendanceSummary(employeeId: string, fromDate: string, toDate: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('attendance')
    .select('status, regular_hours, overtime_hours')
    .eq('employee_id', employeeId)
    .gte('attendance_date', fromDate)
    .lte('attendance_date', toDate);

  const rows = (data ?? []) as Pick<Attendance, 'status' | 'regular_hours' | 'overtime_hours'>[];
  const summary = {
    present: 0, absent: 0, half_day: 0, paid_leave: 0, unpaid_leave: 0,
    totalRegularHours: 0, totalOvertimeHours: 0,
  };
  for (const r of rows) {
    if (r.status in summary) (summary as any)[r.status] += 1;
    summary.totalRegularHours += Number(r.regular_hours ?? 0);
    summary.totalOvertimeHours += Number(r.overtime_hours ?? 0);
  }
  return summary;
}
