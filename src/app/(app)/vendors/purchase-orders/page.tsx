import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listPurchaseOrders } from '../queries';
import { purchaseOrderColumns } from './columns';
import { PoFormDialog } from './po-form-dialog';

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;

  const { rows, totalCount } = await listPurchaseOrders(profile.organization_id, params, { status });

  return (
    <div>
      <PageHeader
        title="Purchase orders"
        description="Draft → sent → received. Goods receipts feed straight into inventory and project material cost."
        actions={<PoFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search PO number…" />
      <DataTable
        columns={purchaseOrderColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/vendors/purchase-orders"
        emptyMessage="No purchase orders yet."
      />
    </div>
  );
}
