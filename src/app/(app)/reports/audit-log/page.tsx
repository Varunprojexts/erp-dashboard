import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listAuditLogs, listAuditedTableNames } from './queries';
import { auditLogColumns } from './columns';
import { TableNameFilter, ActionFilter } from './filters';

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const tableName = typeof sp.table === 'string' ? sp.table : undefined;
  const action = typeof sp.action === 'string' ? sp.action : undefined;

  const [{ rows, totalCount }, tableNames] = await Promise.all([
    listAuditLogs(profile.organization_id, { ...params, tableName, action }),
    listAuditedTableNames(profile.organization_id),
  ]);

  return (
    <div>
      <PageHeader
        title="Activity Log"
        description="Every create, update and reversal across the system — who did it, when, and what changed. Append-only; nothing here can be edited or deleted."
      />
      <DataTableToolbar searchPlaceholder="Search by reason…">
        <TableNameFilter tableNames={tableNames} />
        <ActionFilter />
      </DataTableToolbar>
      <DataTable
        columns={auditLogColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        emptyMessage="No activity recorded yet."
      />
    </div>
  );
}
