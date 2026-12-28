'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { createClient } from '@/lib/supabase/client';
import { collectAll } from '@/lib/backup/collect';
import { addNames, buildWorkbook } from '@/lib/backup/workbook';
import { todayInIndia } from '@/lib/daily/dates';
import { recordFullDownload } from './actions';

/** Builds the file in the browser: the hosting plan allows very little work per request. */
export function DownloadAllButton() {
  const [progress, setProgress] = useState<string | null>(null);
  const { toast } = useToast();

  async function onClick() {
    setProgress('Starting…');
    try {
      const sheets = await collectAll(createClient(), (done, total) => setProgress(`Saving ${done} of ${total}…`));
      const today = todayInIndia();
      const total = sheets.reduce((sum, s) => sum + s.rows.length, 0);
      const summary = {
        name: 'Summary',
        rows: [{ list: `All data on ${today}`, records: null }, ...sheets.map((s) => ({ list: s.name, records: s.rows.length }))],
      };
      const bytes = buildWorkbook([summary, ...addNames(sheets)]);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `shrestha-all-data-${today}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000); // some phones start the download late
      void recordFullDownload().catch(() => undefined);
      toast({ title: 'All data downloaded', description: `${total} records. Keep the file somewhere private.` });
    } catch (error) {
      toast({
        title: 'Download stopped, no file was saved',
        description: `${error instanceof Error ? error.message : 'Something went wrong'}. Please try again.`,
        variant: 'destructive',
      });
    } finally {
      setProgress(null);
    }
  }

  return (
    <Button onClick={onClick} disabled={progress !== null} className="gap-2">
      {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      {progress ?? 'Download all data'}
    </Button>
  );
}
