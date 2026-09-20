import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { parseTableSearchParams } from '@/lib/data-table/parse-search-params';
import { listDocuments, listExpiringDocuments, resolveRelatedName } from './queries';
import { documentColumns } from './columns';
import { UploadDialog } from './upload-dialog';
import { CategoryFilter } from './category-filter';
import { AlertTriangle } from 'lucide-react';

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const params = parseTableSearchParams(sp);
  const relatedTable = typeof sp.related_table === 'string' ? sp.related_table : undefined;
  const relatedId = typeof sp.related_id === 'string' ? sp.related_id : undefined;
  const category = typeof sp.category === 'string' ? sp.category : undefined;
  const scoped = !!relatedTable && !!relatedId;

  const [{ rows, totalCount }, relatedLabel, expiring] = await Promise.all([
    listDocuments(profile.organization_id, params, { relatedTable, relatedId, category }),
    scoped ? resolveRelatedName(relatedTable, relatedId!) : Promise.resolve(null),
    scoped ? Promise.resolve([]) : listExpiringDocuments(profile.organization_id),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Documents"
        description={scoped ? `Filtered to ${relatedTable.replace('_', ' ')}${relatedLabel ? `: ${relatedLabel}` : ''}` : 'Every contract, ID, drawing and compliance file — private, versioned and auditable.'}
        actions={<UploadDialog relatedTable={relatedTable} relatedId={relatedId} relatedLabel={relatedLabel ?? undefined} />}
      />

      {!scoped && expiring.length > 0 && (
        <Card className="border-warning/40 bg-warning/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-warning"><AlertTriangle className="h-4 w-4" /> Expiring within 30 days</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 pt-0">
            {expiring.map((d) => (
              <span key={d.id} className="rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs text-warning">
                {d.file_name} — {d.related_name ?? d.related_table} — {new Date(d.expiry_date!).toLocaleDateString('en-IN')}
              </span>
            ))}
          </CardContent>
        </Card>
      )}

      {scoped && (
        <Link href="/documents" className="text-sm text-primary hover:underline">← All documents</Link>
      )}

      <DataTableToolbar searchPlaceholder="Search file name, description…">
        <CategoryFilter />
      </DataTableToolbar>
      <DataTable
        columns={documentColumns}
        data={rows}
        page={params.page}
        pageSize={params.pageSize}
        totalCount={totalCount}
        emptyMessage="No documents here yet."
      />
    </div>
  );
}
