import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { formatINR, formatIndianNumber } from '@/lib/calculations/currency';
import { listInvoices, getInvoiceSummary } from './queries';
import { exportInvoicesCsv } from './actions';
import { invoiceColumns } from './columns';
import { InvoiceFormDialog } from './invoice-form-dialog';
import { ExportCsvServerButton } from '@/lib/csv/export-csv';

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;
  const [{ rows, totalCount }, summary] = await Promise.all([
    listInvoices(profile.organization_id, { ...params, status }),
    getInvoiceSummary(profile.organization_id),
  ]);

  return (
    <div>
      <PageHeader
        title="Invoices & Payments"
        description="GST invoices, receipts and customer advances."
        actions={
          <>
            <Button variant="outline" size="sm" asChild><Link href="/invoices/payments">Payments</Link></Button>
            <Button variant="outline" size="sm" asChild><Link href="/invoices/advances">Advances</Link></Button>
            <Button variant="outline" size="sm" asChild><Link href="/invoices/credit-notes">Credit notes</Link></Button>
            <ExportCsvServerButton fetchCsv={exportInvoicesCsv} />
            <InvoiceFormDialog />
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <KpiCard label="Outstanding receivables" value={formatINR(summary.outstanding)} />
        <KpiCard label="Overdue invoices" value={formatIndianNumber(summary.overdueCount)} tone={summary.overdueCount > 0 ? 'destructive' : 'default'} />
        <KpiCard label="Drafts awaiting issue" value={formatIndianNumber(summary.draftCount)} tone={summary.draftCount > 0 ? 'warning' : 'default'} />
      </div>

      <DataTableToolbar searchPlaceholder="Search by invoice number…" />
      <DataTable
        columns={invoiceColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/invoices"
        emptyMessage="No invoices yet."
      />
    </div>
  );
}
