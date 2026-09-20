import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listPayments } from './queries';
import { paymentColumns } from './columns';
import { PaymentFormDialog } from './payment-form-dialog';

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const { rows, totalCount } = await listPayments(profile.organization_id, params);

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Receipts from customers, allocated against one or more invoices."
        actions={<PaymentFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search by reference…" />
      <DataTable
        columns={paymentColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/invoices/payments"
        emptyMessage="No payments recorded yet."
      />
    </div>
  );
}
