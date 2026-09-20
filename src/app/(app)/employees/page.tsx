import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listEmployees } from './queries';
import { exportEmployeesCsv } from './actions';
import { employeeColumns } from './columns';
import { EmployeeFormDialog } from './employee-form-dialog';
import { BulkImportDialog } from './bulk-import-dialog';
import { ExportCsvServerButton } from '@/lib/csv/export-csv';

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const { rows, totalCount } = await listEmployees(profile.organization_id, params);

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Your full worker directory — assignments, attendance and payroll all reference this."
        actions={
          <>
            <ExportCsvServerButton fetchCsv={exportEmployeesCsv} />
            <BulkImportDialog />
            <EmployeeFormDialog />
          </>
        }
      />
      <DataTableToolbar searchPlaceholder="Search by name, code or trade…" />
      <DataTable
        columns={employeeColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/employees"
        emptyMessage="No employees yet — add one or bulk-import a CSV."
      />
    </div>
  );
}
