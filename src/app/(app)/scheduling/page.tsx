import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listAssignments } from './queries';
import { scheduleColumns } from './columns';
import { ScheduleAssignDialog } from './schedule-assign-dialog';

export default async function SchedulingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp, { pageSize: 50 });
  const status = typeof sp.status === 'string' ? sp.status : undefined;

  const { rows, totalCount } = await listAssignments(profile.organization_id, params, { status });

  return (
    <div>
      <PageHeader
        title="Scheduling"
        description="Who's assigned where, right now — the database blocks a double-booking unless you explicitly confirm the exception."
        actions={<ScheduleAssignDialog />}
      />
      <DataTable
        columns={scheduleColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/projects"
        rowIdKey="project_id"
        emptyMessage="No active assignments."
      />
    </div>
  );
}
