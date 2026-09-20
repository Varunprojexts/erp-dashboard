import { PageHeader } from '@/components/page-header';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listAttendance } from './queries';
import { BulkEntryDialog } from './bulk-entry-dialog';
import { AttendanceTable } from './attendance-table';
import { DataTablePagination } from '@/components/data-table/data-table-pagination';

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp, { pageSize: 50 });
  const date = typeof sp.date === 'string' ? sp.date : undefined;
  const project = typeof sp.project === 'string' ? sp.project : undefined;

  const { rows, totalCount } = await listAttendance(profile.organization_id, params, { date, projectId: project });

  return (
    <div>
      <PageHeader
        title="Attendance"
        description="Daily attendance, driving both payroll and project cost — approve before it locks into a payroll run."
        actions={<BulkEntryDialog />}
      />
      <AttendanceTable rows={rows} />
      <DataTablePagination page={params.page} pageSize={params.pageSize} totalCount={totalCount} />
    </div>
  );
}
