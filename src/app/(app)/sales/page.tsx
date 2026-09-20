import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { formatINR, formatIndianNumber } from '@/lib/calculations/currency';
import { listLeadsForKanban, listLeads, getSalesPipelineSummary } from './queries';
import { leadColumns } from './columns';
import { KanbanBoard } from './kanban-board';
import { LeadFormDialog } from './lead-form-dialog';
import { StageFilter } from './stage-filter';

export default async function SalesPipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const stage = typeof sp.stage === 'string' ? sp.stage : undefined;

  const [kanbanLeads, { rows, totalCount }, summary] = await Promise.all([
    listLeadsForKanban(profile.organization_id),
    listLeads(profile.organization_id, { ...params, stage }),
    getSalesPipelineSummary(profile.organization_id),
  ]);

  return (
    <div>
      <PageHeader
        title="Sales Pipeline"
        description="Leads from first contact through to a won or lost deal."
        actions={<LeadFormDialog />}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Open pipeline" value={formatIndianNumber(summary.openCount)} hint={formatINR(summary.openValue)} />
        <KpiCard label="Follow-ups overdue" value={formatIndianNumber(summary.overdueFollowUps)} tone={summary.overdueFollowUps > 0 ? 'warning' : 'default'} />
        <KpiCard label="Won this month" value={formatIndianNumber(summary.wonThisMonth)} tone="success" />
        <KpiCard label="Lost this month" value={formatIndianNumber(summary.lostThisMonth)} tone={summary.lostThisMonth > 0 ? 'destructive' : 'default'} />
      </div>

      <Tabs defaultValue="kanban">
        <TabsList>
          <TabsTrigger value="kanban">Kanban</TabsTrigger>
          <TabsTrigger value="list">List</TabsTrigger>
        </TabsList>
        <TabsContent value="kanban" className="pt-3">
          <KanbanBoard leads={kanbanLeads} />
        </TabsContent>
        <TabsContent value="list" className="pt-3">
          <DataTableToolbar searchPlaceholder="Search by company, contact or phone…">
            <StageFilter />
          </DataTableToolbar>
          <DataTable
            columns={leadColumns}
            data={rows}
            page={params.page}
            pageSize={params.pageSize}
            totalCount={totalCount}
            rowHrefBase="/sales"
            emptyMessage="No leads match this view."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
