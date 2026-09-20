import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { AuditLog } from '@/lib/types/database';

const SORTABLE = new Set(['created_at', 'action', 'table_name']);

export type AuditLogWithActor = AuditLog & { actor_name: string };

export async function listAuditLogs(
  organizationId: string,
  params: TableQueryParams & { tableName?: string; action?: string }
) {
  const supabase = await createClient();
  let query = supabase
    .from('audit_logs')
    .select('*, profiles(display_name)', { count: 'exact' })
    .eq('organization_id', organizationId);

  if (params.tableName) query = query.eq('table_name', params.tableName);
  if (params.action) query = query.eq('action', params.action);
  if (params.q) query = query.ilike('reason', `%${params.q}%`);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' });
  query = query.range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  const rows = (data ?? []).map((row: any) => {
    const { profiles, ...log } = row;
    return { ...log, actor_name: profiles?.display_name ?? 'System' } as AuditLogWithActor;
  });
  return { rows, totalCount: count ?? 0 };
}

/** Distinct table names actually present in the log, for the filter dropdown — avoids a hardcoded list that drifts from what fn_audit_row is actually attached to. */
export async function listAuditedTableNames(organizationId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('audit_logs')
    .select('table_name')
    .eq('organization_id', organizationId)
    .limit(2000);
  return Array.from(new Set((data ?? []).map((r) => r.table_name))).sort();
}
