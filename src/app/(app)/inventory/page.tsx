import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { formatIndianNumber, formatINR } from '@/lib/calculations/currency';
import { listInventoryItems, listInventorySummary } from './queries';
import { inventoryColumns } from './columns';
import { ItemFormDialog } from './item-form-dialog';

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const itemType = typeof sp.type === 'string' ? sp.type : undefined;
  const lowStockOnly = sp.low === '1';

  const [{ rows, totalCount }, summary] = await Promise.all([
    listInventoryItems(profile.organization_id, params, { itemType, lowStockOnly }),
    listInventorySummary(profile.organization_id),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory"
        description="Tools, consumables and assets — every quantity change is a recorded, auditable movement."
        actions={<ItemFormDialog />}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Items tracked" value={formatIndianNumber(summary.totalItems)} />
        <KpiCard label="Low stock alerts" value={formatIndianNumber(summary.lowStock)} tone={summary.lowStock > 0 ? 'destructive' : 'default'} />
        <KpiCard label="Estimated stock value" value={formatINR(summary.totalValue)} />
      </div>

      <DataTableToolbar searchPlaceholder="Search by name, code, category…" />
      <DataTable
        columns={inventoryColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/inventory"
        emptyMessage="No inventory items yet."
      />
    </div>
  );
}
