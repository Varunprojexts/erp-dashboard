import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listVendors } from './queries';
import { vendorColumns } from './columns';
import { VendorFormDialog } from './vendor-form-dialog';
import { FileStack } from 'lucide-react';

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;

  const { rows, totalCount } = await listVendors(profile.organization_id, params, { status });

  return (
    <div>
      <PageHeader
        title="Vendors"
        description="Suppliers of materials, tools and subcontracted services."
        actions={
          <>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link href="/vendors/purchase-orders"><FileStack className="h-4 w-4" /> Purchase orders</Link>
            </Button>
            <VendorFormDialog />
          </>
        }
      />
      <DataTableToolbar searchPlaceholder="Search by name, GSTIN…" />
      <DataTable
        columns={vendorColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/vendors"
        emptyMessage="No vendors yet."
      />
    </div>
  );
}
