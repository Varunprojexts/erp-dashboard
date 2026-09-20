import { createClient } from '@/lib/supabase/server';
import type { CompanyOverview, CustomerReceivables } from '@/lib/types/database';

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
