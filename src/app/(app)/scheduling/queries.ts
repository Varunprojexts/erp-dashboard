import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { ProjectAssignment } from '@/lib/types/database';

export async function listAssignments(
  organizationId: string,
  params: TableQueryParams,
  filters: { status?: string; projectId?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('project_assignments')
    // employees needs an explicit FK hint (!project_assignments_employee_id_fkey) because
    // project_assignments has two FKs into employees — employee_id (who's assigned) and
    // supervisor_employee_id. Without the hint PostgREST returns a PGRST201 "more than one
    // relationship was found" error and this page crashes.
    .select('*, employees!project_assignments_employee_id_fkey(full_name, employee_code), projects(project_name, project_code)', { count: 'exact' })
    .eq('organization_id', organizationId);

  if (filters.status) query = query.eq('status', filters.status);
  else query = query.eq('status', 'active');
  if (filters.projectId) query = query.eq('project_id', filters.projectId);

  query = query.order('start_date', { ascending: false }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => ({
    ...row,
    employee_name: row.employees?.full_name ?? 'Unknown',
    employee_code: row.employees?.employee_code ?? '',
    project_name: row.projects?.project_name ?? 'Unknown',
    project_code: row.projects?.project_code ?? '',
  }));
  return {
    rows: rows as (ProjectAssignment & { employee_name: string; employee_code: string; project_name: string; project_code: string })[],
    totalCount: count ?? 0,
  };
}
