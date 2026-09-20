import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listCreditNotes } from './queries';
import { creditNoteColumns } from './columns';
import { CreditNoteFormDialog } from './credit-note-form-dialog';

export default async function CreditNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const status = typeof sp.status === 'string' ? sp.status : undefined;
  const { rows, totalCount } = await listCreditNotes(profile.organization_id, { ...params, status });

  return (
    <div>
      <PageHeader
        title="Credit Notes"
        description="Corrections to an already-issued invoice — never a silent edit or deletion of the original."
        actions={<CreditNoteFormDialog />}
      />
      <DataTableToolbar searchPlaceholder="Search by credit note number…" />
      <DataTable
        columns={creditNoteColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        rowHrefBase="/invoices/credit-notes"
        emptyMessage="No credit notes yet."
      />
    </div>
  );
}
