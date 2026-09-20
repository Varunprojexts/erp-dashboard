import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { Attendance } from '@/lib/types/database';

export async function listAttendance(
  organizationId: string,
  params: TableQueryParams,
  filters: { date?: string; projectId?: string; status?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('attendance')
    .select('*, employees(full_name, employee_code), projects(project_name, project_code)', { count: 'exact' })
    .eq('organization_id', organizationId);

  if (filters.date) query = query.eq('attendance_date', filters.date);
  if (filters.projectId) query = query.eq('project_id', filters.projectId);
  if (filters.status) query = query.eq('status', filters.status);

  query = query.order('attendance_date', { ascending: false }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => ({
    ...row,
    employee_name: row.employees?.full_name ?? 'Unknown',
    employee_code: row.employees?.employee_code ?? '',
    project_name: row.projects?.project_name ?? 'Unknown',
  }));
  return { rows: rows as (Attendance & { employee_name: string; employee_code: string; project_name: string })[], totalCount: count ?? 0 };
}

/** Everyone actively assigned to a project on a given date — the roster a
 * supervisor marks attendance against (spec: "bulk attendance entry"). */
export async function getProjectRosterForDate(projectId: string, date: string) {
  const supabase = await createClient();
  const { data: assignments } = await supabase
    .from('project_assignments')
    // employees needs an explicit FK hint (!project_assignments_employee_id_fkey) because
    // project_assignments has two FKs into employees — employee_id and supervisor_employee_id.
    // Without the hint PostgREST returns a PGRST201 "more than one relationship" error and
    // the bulk attendance entry dialog crashes when opened.
    .select('id, employee_id, trade_at_assignment, shift, employees!project_assignments_employee_id_fkey(full_name, employee_code)')
    .eq('project_id', projectId)
    .eq('status', 'active')
    .lte('start_date', date)
    .or(`end_date.is.null,end_date.gte.${date}`);

  const { data: existing } = await supabase
    .from('attendance')
    .select('*')
    .eq('project_id', projectId)
    .eq('attendance_date', date);

  const existingByEmployee = new Map((existing ?? []).map((a) => [a.employee_id, a]));

  return (assignments ?? []).map((a: any) => ({
    assignment_id: a.id,
    employee_id: a.employee_id,
    employee_name: a.employees?.full_name ?? 'Unknown',
    employee_code: a.employees?.employee_code ?? '',
    trade: a.trade_at_assignment,
    shift: a.shift,
    existing: existingByEmployee.get(a.employee_id) ?? null,
  }));
}

export async function listActiveProjectsForSelect(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('id, project_name, project_code')
    .eq('organization_id', organizationId)
    .in('status', ['active', 'upcoming', 'on_hold', 'at_risk'])
    .is('archived_at', null)
    .order('project_name')
    .limit(300);
  return data ?? [];
}
