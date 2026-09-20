export interface TableQueryParams {
  page: number;
  pageSize: number;
  sort: string | null;
  dir: 'asc' | 'desc';
  q: string;
}

/**
 * Every module's list page reads pagination/sort/search state from the URL
 * (not component state), so a link to a filtered/sorted/paged view is
 * shareable and survives a refresh — and so the server component doing the
 * actual Supabase query and the client DataTable rendering it agree on the
 * current state without prop-drilling a client-side store.
 */
export function parseTableSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
  defaults: Partial<TableQueryParams> = {}
): TableQueryParams {
  const get = (key: string) => {
    const v = searchParams[key];
    return Array.isArray(v) ? v[0] : v;
  };

  const page = Math.max(1, Number(get('page') ?? defaults.page ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(10, Number(get('pageSize') ?? defaults.pageSize ?? 25) || 25));
  const sort = get('sort') ?? defaults.sort ?? null;
  const dirRaw = get('dir') ?? defaults.dir ?? 'desc';
  const dir: 'asc' | 'desc' = dirRaw === 'asc' ? 'asc' : 'desc';
  const q = get('q') ?? defaults.q ?? '';

  return { page, pageSize, sort, dir, q };
}

export function tableRange(params: TableQueryParams): [number, number] {
  const from = (params.page - 1) * params.pageSize;
  const to = from + params.pageSize - 1;
  return [from, to];
}
