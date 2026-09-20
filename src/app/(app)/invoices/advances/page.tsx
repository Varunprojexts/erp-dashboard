import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listAdvances } from './queries';
import { advanceColumns } from './columns';
import { AdvanceFormDialog } from './advance-form-dialog';

export default async function AdvancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;
  const { rows, totalCount } = await listAdvances(profile.organization_id, { ...params, status });

  return (
    <div>
      <PageHeader
        title="Customer Advances"
        description="Money received ahead of a final invoice — a liability until applied."
        actions={<AdvanceFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search by reference…" />
      <DataTable
        columns={advanceColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/invoices/advances"
        emptyMessage="No advances recorded yet."
      />
    </div>
  );
}
