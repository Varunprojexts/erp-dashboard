import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, DailyEntryRow } from '@/lib/types/database';

type Client = SupabaseClient<Database>;

/** Everyone's entry for one day. Takes the client so the dashboard (RLS) and the bot (service role) share it. */
export async function listDailyEntries(supabase: Client, organizationId: string, date: string): Promise<DailyEntryRow[]> {
  const { data, error } = await supabase
    .from('v_daily_entries')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('entry_date', date)
    .order('full_name');
  if (error) throw error;
  return (data ?? []) as DailyEntryRow[];
}

/** Every entry from one day to another, newest day first. */
export async function listEntriesBetween(supabase: Client, organizationId: string, from: string, to: string): Promise<DailyEntryRow[]> {
  const PAGE = 1000; // Supabase returns at most this many rows at a time
  const rows: DailyEntryRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from('v_daily_entries')
      .select('*')
      .eq('organization_id', organizationId)
      .gte('entry_date', from)
      .lte('entry_date', to)
      .order('entry_date', { ascending: false })
      .order('full_name')
      .order('id')
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as DailyEntryRow[]));
    if ((data ?? []).length < PAGE) return rows;
  }
}

export async function listEmployeeDays(supabase: Client, employeeId: string, opts: { from?: string; limit?: number } = {}): Promise<DailyEntryRow[]> {
  let query = supabase.from('v_daily_entries').select('*').eq('employee_id', employeeId);
  if (opts.from) query = query.gte('entry_date', opts.from);
  const { data, error } = await query.order('entry_date', { ascending: false }).limit(opts.limit ?? 60);
  if (error) throw error;
  return (data ?? []) as DailyEntryRow[];
}

/** Workers with an active assignment covering this date but no daily entry. */
export async function listWorkersWithoutEntry(supabase: Client, organizationId: string, date: string): Promise<string[]> {
  const [assigned, entries] = await Promise.all([
    supabase
      .from('project_assignments')
      .select('employee_id, employees!project_assignments_employee_id_fkey(full_name, archived_at)')
      .eq('organization_id', organizationId)
      .eq('status', 'active')
      .lte('start_date', date)
      .or(`end_date.is.null,end_date.gte.${date}`),
    supabase.from('daily_entries').select('employee_id').eq('organization_id', organizationId).eq('entry_date', date),
  ]);
  if (assigned.error) throw assigned.error;
  if (entries.error) throw entries.error;
  const done = new Set((entries.data ?? []).map((e) => e.employee_id));
  const names = new Map<string, string>();
  for (const a of (assigned.data ?? []) as any[]) {
    if (!done.has(a.employee_id) && a.employees && !a.employees.archived_at) names.set(a.employee_id, a.employees.full_name);
  }
  return [...names.values()].sort();
}

export interface DayTotals { workers: number; transport: number; food: number; stay: number; other: number; expense: number; advance: number }

export function sumDays(rows: DailyEntryRow[]): DayTotals {
  const t: DayTotals = { workers: new Set(rows.map((r) => r.employee_id)).size, transport: 0, food: 0, stay: 0, other: 0, expense: 0, advance: 0 };
  for (const r of rows) {
    t.transport += Number(r.transport);
    t.food += Number(r.food);
    t.stay += Number(r.stay);
    t.other += Number(r.other);
    t.expense += Number(r.total_expense);
    t.advance += Number(r.advance);
  }
  return t;
}
