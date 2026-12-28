import { createClient } from '@/lib/supabase/server';
import type { CompanyOverview, CustomerReceivables, DailyEntryRow } from '@/lib/types/database';
import { formatDay, shiftDate } from '@/lib/daily/dates';
import { listEntriesBetween } from '@/lib/daily/queries';

export async function getCompanyOverview(organizationId: string): Promise<CompanyOverview | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('v_company_overview')
    .select('*')
    .eq('organization_id', organizationId)
    .maybeSingle();
  return (data as CompanyOverview) ?? null;
}

export async function getReceivablesAging(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('v_customer_receivables')
    .select('*')
    .eq('organization_id', organizationId);

  const rows = (data ?? []) as CustomerReceivables[];
  return rows.reduce(
    (acc, r) => {
      acc.not_due += r.not_due;
      acc.overdue_0_30 += r.overdue_0_30;
      acc.overdue_31_60 += r.overdue_31_60;
      acc.overdue_61_90 += r.overdue_61_90;
      acc.overdue_90_plus += r.overdue_90_plus;
      return acc;
    },
    { not_due: 0, overdue_0_30: 0, overdue_31_60: 0, overdue_61_90: 0, overdue_90_plus: 0 }
  );
}

export async function getProjectStatusCounts(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('projects')
    .select('status')
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  const counts: Record<string, number> = {};
  for (const row of (data ?? []) as { status: string }[]) {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
  }
  return counts;
}

export async function getTopReceivables(organizationId: string, limit = 5) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('v_customer_receivables')
    .select('*')
    .eq('organization_id', organizationId)
    .order('total_outstanding', { ascending: false })
    .limit(limit);
  return (data ?? []) as CustomerReceivables[];
}

export interface DaySpend { date: string; label: string; total: number; workers: number; transport: number; food: number; stay: number; other: number }

/** The last 60 days, oldest first with a zero for days without entries, and the entries themselves, newest first. */
export async function getDailySpending(organizationId: string, today: string): Promise<{ days: DaySpend[]; entries: DailyEntryRow[] }> {
  const days = Array.from({ length: 60 }, (_, i): DaySpend => {
    const date = shiftDate(today, i - 59);
    return { date, label: formatDay(date).replace(/ \d{4}$/, ''), total: 0, workers: 0, transport: 0, food: 0, stay: 0, other: 0 };
  });
  const byDate = new Map(days.map((d) => [d.date, d]));
  const entries = await listEntriesBetween(await createClient(), organizationId, days[0]!.date, today);
  for (const r of entries) {
    const d = byDate.get(r.entry_date);
    if (!d) continue;
    d.workers += 1;
    d.total += Number(r.total_expense);
    for (const k of ['transport', 'food', 'stay', 'other'] as const) d[k] += Number(r[k]);
  }
  return { days, entries };
}
