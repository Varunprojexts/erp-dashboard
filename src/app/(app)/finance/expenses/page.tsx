import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listExpenses, listFinancialAccounts } from './queries';
import { ExpensesTable } from './columns';
import { ExpenseFormDialog } from './expense-form-dialog';

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;
  const project = typeof sp.project === 'string' ? sp.project : undefined;

  const [{ rows, totalCount }, accounts] = await Promise.all([
    listExpenses(profile.organization_id, params, { status, projectId: project }),
    listFinancialAccounts(profile.organization_id),
  ]);

  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Submit → approve → mark paid. Every approved expense against a project counts toward its actual cost."
        actions={
          <>
            <Button variant="outline" size="sm" asChild><Link href="/finance/expenses/recurring">Recurring expenses</Link></Button>
            <ExpenseFormDialog />
          </>
        }
      />
      <DataTableToolbar searchPlaceholder="Search descriptions…" />
      <ExpensesTable
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        accounts={accounts}
        emptyMessage="No expenses recorded yet."
      />
    </div>
  );
}
