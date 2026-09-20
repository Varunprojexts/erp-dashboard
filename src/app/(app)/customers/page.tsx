import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listCustomers } from './queries';
import { exportCustomersCsv } from './actions';
import { customerColumns } from './columns';
import { CustomerFormDialog } from './customer-form-dialog';
import { ExportCsvServerButton } from '@/lib/csv/export-csv';

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const { rows, totalCount } = await listCustomers(profile.organization_id, params);

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Every company you bill — projects, quotations and invoices all link back here."
        actions={
          <>
            <ExportCsvServerButton fetchCsv={exportCustomersCsv} />
            <CustomerFormDialog />
          </>
        }
      />
      <DataTableToolbar searchPlaceholder="Search by name or GSTIN…" />
      <DataTable
        columns={customerColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/customers"
        emptyMessage="No customers yet — add your first one to get started."
      />
    </div>
  );
}
