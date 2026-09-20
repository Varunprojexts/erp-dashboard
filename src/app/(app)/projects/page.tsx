import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listProjects } from './queries';
import { projectColumns } from './columns';
import { ProjectFormDialog } from './project-form-dialog';

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const { rows, totalCount } = await listProjects(profile.organization_id, params);

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Every customer contract, as its own workspace — workers, attendance, budget, expenses, documents and billing."
        actions={<ProjectFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search by name or code…" />
      <DataTable
        columns={projectColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/projects"
        emptyMessage="No projects yet — create your first one."
      />
    </div>
  );
}
