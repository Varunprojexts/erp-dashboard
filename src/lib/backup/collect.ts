import type { SupabaseClient } from '@supabase/supabase-js';
import { BACKUP_TABLES, type BackupTable } from './tables';
import type { Row, Sheet } from './workbook';

const PAGE = 1000;

/**
 * Reads one whole list. Supabase returns a limited number of rows at a time,
 * so this keeps asking until an empty page: a short page is not proof of the end.
 */
async function readAll(supabase: SupabaseClient, { table, label, key = 'id' }: BackupTable): Promise<Row[]> {
  const rows: Row[] = [];
  let expected = 0;
  for (;;) {
    let query = supabase.from(table).select('*', rows.length ? undefined : { count: 'exact' }).order(key).limit(PAGE);
    if (rows.length) query = query.gt(key, rows[rows.length - 1]![key]);
    const { data, error, count } = await query;
    if (error) throw new Error(`${label}: ${error.message}`);
    if (!rows.length) {
      if (count === null) throw new Error(`${label}: could not count the records`);
      expected = count;
    }
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length === 0 || (page.length < PAGE && rows.length >= expected)) break;
  }
  if (rows.length < expected) throw new Error(`${label}: only ${rows.length} of ${expected} records arrived`);
  return rows;
}

/** Every list, or an error. Never a partial copy that looks complete. */
export async function collectAll(supabase: SupabaseClient, onProgress: (done: number, total: number) => void): Promise<Sheet[]> {
  const sheets: Sheet[] = new Array(BACKUP_TABLES.length);
  let next = 0;
  let done = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < BACKUP_TABLES.length) {
      const i = next++;
      const item = BACKUP_TABLES[i]!;
      try {
        sheets[i] = { name: item.label, rows: await readAll(supabase, item) };
      } catch (error) {
        failed = true;
        throw error;
      }
      onProgress(++done, BACKUP_TABLES.length);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  // The company row is always there; if it is missing, access was refused and every list would look empty.
  if (sheets.find((s) => s.name === 'Company')?.rows.length !== 1) throw new Error('Please sign in again');
  return sheets;
}
