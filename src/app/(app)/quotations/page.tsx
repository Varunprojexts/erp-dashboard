import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listQuotations } from './queries';
import { quotationColumns } from './columns';
import { QuotationFormDialog } from './quotation-form-dialog';

export default async function QuotationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;
  const { rows, totalCount } = await listQuotations(profile.organization_id, { ...params, status });

  return (
    <div>
      <PageHeader
        title="Quotations"
        description="Priced proposals sent to customers — accept one to convert it straight into a GST invoice."
        actions={<QuotationFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search by quotation number…" />
      <DataTable
        columns={quotationColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/quotations"
        emptyMessage="No quotations yet."
      />
    </div>
  );
}
