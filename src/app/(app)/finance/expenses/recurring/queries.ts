import { createClient } from '@/lib/supabase/server';
import type { RecurringExpenseTemplate } from '@/lib/types/database';

export async function listRecurringExpenseTemplates(
  organizationId: string
): Promise<(RecurringExpenseTemplate & { category_name: string; project_name: string | null })[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('recurring_expense_templates')
    .select('*, expense_categories(name), projects(project_name)')
    .eq('organization_id', organizationId)
    .order('next_due_date');
  return (data ?? []).map((row: any) => ({
    ...row,
    category_name: row.expense_categories?.name ?? '—',
    project_name: row.projects?.project_name ?? null,
  }));
}
