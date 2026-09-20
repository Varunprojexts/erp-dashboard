'use client';

import { useState, useTransition } from 'react';
import Papa from 'papaparse';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { bulkImportEmployees, type BulkImportRow } from './actions';
import { Upload, FileDown } from 'lucide-react';

const REQUIRED_COLUMNS = ['full_name', 'trade', 'joining_date', 'wage_method', 'base_rate'];
const SAMPLE_CSV =
  'employee_code,full_name,phone,trade,employment_type,joining_date,wage_method,base_rate,city,state\n' +
  ',Ramesh Kumar,9876543210,Mason,temporary,2026-01-15,daily,750,Pune,Maharashtra\n';

export function BulkImportDialog() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<BulkImportRow[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function handleFile(file: File) {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const missing = REQUIRED_COLUMNS.filter((c) => !result.meta.fields?.includes(c));
        if (missing.length > 0) {
          setFileErrors([`Missing required column(s): ${missing.join(', ')}`]);
          setRows([]);
          return;
        }
        setFileErrors([]);
        setRows(
          result.data.map((r) => ({
            employee_code: r.employee_code?.trim() || undefined,
            full_name: r.full_name?.trim() ?? '',
            phone: r.phone?.trim(),
            trade: r.trade?.trim() ?? '',
            employment_type: r.employment_type?.trim(),
            joining_date: r.joining_date?.trim() ?? '',
            wage_method: r.wage_method?.trim().toLowerCase() ?? '',
            base_rate: Number(r.base_rate) || 0,
            city: r.city?.trim(),
            state: r.state?.trim(),
          }))
        );
      },
    });
  }

  function downloadSample() {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employee_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function submit() {
    startTransition(async () => {
      const result = await bulkImportEmployees(rows);
      if (result.success) {
        toast({ title: `Imported ${result.data.inserted} employees` });
        setOpen(false);
        setRows([]);
        router.refresh();
      } else {
        toast({ title: 'Import failed', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5">
          <Upload className="h-4 w-4" /> Bulk import
        </Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>Bulk import employees</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-md border border-dashed p-4">
            <div>
              <p className="text-sm font-medium">Upload a CSV file</p>
              <p className="text-xs text-muted-foreground">
                Required columns: {REQUIRED_COLUMNS.join(', ')}. Optional: employee_code, phone, employment_type, city, state.
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={downloadSample}>
                <FileDown className="h-3.5 w-3.5" /> Sample CSV
              </Button>
              <label>
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                />
                <Button type="button" size="sm" asChild>
                  <span>Choose file</span>
                </Button>
              </label>
            </div>
          </div>

          {fileErrors.length > 0 && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{fileErrors.join(' ')}</p>
          )}

          {rows.length > 0 && (
            <div className="max-h-80 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Trade</TableHead>
                    <TableHead>Joining</TableHead>
                    <TableHead>Wage</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-muted-foreground">{r.employee_code || 'auto'}</TableCell>
                      <TableCell>{r.full_name}</TableCell>
                      <TableCell>{r.trade}</TableCell>
                      <TableCell>{r.joining_date}</TableCell>
                      <TableCell className="capitalize">{r.wage_method}</TableCell>
                      <TableCell className="text-right">{r.base_rate}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="button" disabled={rows.length === 0 || pending} onClick={submit}>
            {pending ? 'Importing…' : `Import ${rows.length || ''} employees`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
