import Papa from 'papaparse';

/**
 * Server-safe CSV string builder (no 'use client' — callable from Server
 * Actions that export a module's full, filter-matching dataset rather than
 * just whatever page of it the DataTable currently has client-side).
 */
export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const data = rows.map((row) => {
    const record: Record<string, string | number | boolean | null | undefined> = {};
    for (const col of columns) record[col.header] = col.value(row);
    return record;
  });
  return Papa.unparse(data, { columns: columns.map((c) => c.header) });
}
