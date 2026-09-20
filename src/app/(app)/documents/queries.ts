import { createClient } from '@/lib/supabase/server';
import { tableRange, type TableQueryParams } from '@/lib/data-table/parse-search-params';
import type { DocumentRow } from '@/lib/types/database';

const SORTABLE = new Set(['created_at', 'document_date', 'expiry_date', 'file_name']);

export async function listDocuments(
  organizationId: string,
  params: TableQueryParams,
  filters: { relatedTable?: string; relatedId?: string; category?: string } = {}
) {
  const supabase = await createClient();
  let query = supabase
    .from('documents')
    .select('*', { count: 'exact' })
    .eq('organization_id', organizationId)
    .is('archived_at', null);

  if (params.q) query = query.or(`file_name.ilike.%${params.q}%,description.ilike.%${params.q}%`);
  if (filters.relatedTable) query = query.eq('related_table', filters.relatedTable);
  if (filters.relatedId) query = query.eq('related_id', filters.relatedId);
  if (filters.category) query = query.eq('category', filters.category);

  const sortColumn = params.sort && SORTABLE.has(params.sort) ? params.sort : 'created_at';
  query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(...tableRange(params));

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as DocumentRow[], totalCount: count ?? 0 };
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from('documents').select('*').eq('id', id).maybeSingle();
  return (data as DocumentRow) ?? null;
}

export async function listDocumentVersions(documentId: string): Promise<DocumentRow[]> {
  const supabase = await createClient();
  // Walk both directions: the row itself, anything it superseded, and
  // anything that superseded it, oldest first.
  const { data } = await supabase
    .from('documents')
    .select('*')
    .or(`id.eq.${documentId},previous_version_id.eq.${documentId}`)
    .order('version', { ascending: true });
  return (data ?? []) as DocumentRow[];
}

export async function listExpiringDocuments(organizationId: string, withinDays = 30) {
  const supabase = await createClient();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + withinDays);
  const { data } = await supabase
    .from('v_document_expiry')
    .select('*')
    .eq('organization_id', organizationId)
    .lte('expiry_date', cutoff.toISOString().slice(0, 10))
    .order('expiry_date', { ascending: true })
    .limit(20);
  // Cast through `unknown` first: the Supabase client resolves this view's
  // row type via the catch-all index signature on `Tables` rather than the
  // specific entry registered for it under `Views` in database.ts, so a
  // direct cast is rejected as "insufficient overlap" even though the view
  // (see the migration for v_document_expiry) really does return every
  // documents column plus related_name.
  return (data ?? []) as unknown as (DocumentRow & { related_name: string | null })[];
}

/**
 * Best-effort friendly label for the record a document is attached to —
 * covers the levels users actually browse to from elsewhere in the app
 * (customers/projects/employees/vendors); other levels just show their
 * table name, which is still unambiguous.
 */
const RELATED_NAME_TABLES = {
  customers: 'display_name',
  projects: 'project_name',
  employees: 'full_name',
  vendors: 'display_name',
} as const;

export async function resolveRelatedName(relatedTable: string, relatedId: string | null): Promise<string | null> {
  if (!relatedId) return null;
  if (!(relatedTable in RELATED_NAME_TABLES)) return null;
  const table = relatedTable as keyof typeof RELATED_NAME_TABLES;
  const column = RELATED_NAME_TABLES[table];
  const supabase = await createClient();
  const { data } = await supabase.from(table).select(column).eq('id', relatedId).maybeSingle();
  return (data as any)?.[column] ?? null;
}
