'use client';

/**
 * Client-side pieces of CSV export. Two ways to use it:
 *  - <ExportCsvButton rows={...} columns={...} /> when the page already has
 *    the full dataset client-side (e.g. a Reports table fetched in full,
 *    not paginated).
 *  - <ExportCsvServerButton fetchCsv={someServerAction} /> when the list is
 *    server-paginated and only the current page's rows are on the client —
 *    the server action re-runs the same filters with no page limit and
 *    returns the whole matching set as CSV text.
 * Either way nothing is written to disk here; the string is turned into a
 * browser download directly, since the data is already in hand once the
 * action/props resolve.
 */
import { useState } from 'react';
import { toCsv, type CsvColumn } from './to-csv';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Download, Loader2 } from 'lucide-react';
import type { ActionResult } from '@/lib/actions/action-result';

export function downloadCsv(csv: string, filename: string) {
  // A UTF-8 BOM keeps Indian-rupee/number formatting and any non-ASCII
  // names from turning into mojibake when the file is opened in Excel.
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ExportCsvButton<T>({
  rows,
  columns,
  filename,
  label = 'Export CSV',
}: {
  rows: T[];
  columns: CsvColumn<T>[];
  filename: string;
  label?: string;
}) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="gap-1.5"
      disabled={rows.length === 0}
      onClick={() => downloadCsv(toCsv(rows, columns), filename)}
    >
      <Download className="h-3.5 w-3.5" /> {label}
    </Button>
  );
}

export function ExportCsvServerButton({
  fetchCsv,
  label = 'Export CSV',
}: {
  fetchCsv: () => Promise<ActionResult<{ csv: string; filename: string }>>;
  label?: string;
}) {
  const [pending, setPending] = useState(false);
  const { toast } = useToast();

  async function onClick() {
    setPending(true);
    try {
      const result = await fetchCsv();
      if (result.success) {
        downloadCsv(result.data.csv, result.data.filename);
      } else {
        toast({ title: 'Could not export CSV', description: result.error, variant: 'destructive' });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Button size="sm" variant="outline" className="gap-1.5" disabled={pending} onClick={onClick}>
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {label}
    </Button>
  );
}
