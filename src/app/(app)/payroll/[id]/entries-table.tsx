'use client';

import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Currency } from '@/components/currency';
import { Badge } from '@/components/ui/badge';
import { EntryDetailDialog } from './entry-detail-dialog';
import { getEntryAdjustments, getEmployeeAdvances } from '../actions';
import type { PayrollEntry, PayrollAdjustment, EmployeeAdvance } from '@/lib/types/database';

type Entry = PayrollEntry & { employee_name: string; employee_code: string };

export function EntriesTable({ entries, accounts, locked }: { entries: Entry[]; accounts: { id: string; name: string }[]; locked: boolean }) {
  const [selected, setSelected] = useState<Entry | null>(null);
  const [adjustments, setAdjustments] = useState<PayrollAdjustment[]>([]);
  const [advances, setAdvances] = useState<EmployeeAdvance[]>([]);

  async function openEntry(entry: Entry) {
    setSelected(entry);
    const [entryAdjustments, employeeAdvances] = await Promise.all([
      getEntryAdjustments(entry.id),
      getEmployeeAdvances(entry.employee_id),
    ]);
    setAdjustments(entryAdjustments);
    setAdvances(employeeAdvances);
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Employee</TableHead>
            <TableHead>Wage</TableHead>
            <TableHead className="text-right">Gross</TableHead>
            <TableHead className="text-right">Deductions</TableHead>
            <TableHead className="text-right">Net pay</TableHead>
            <TableHead className="text-right">Paid</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.length === 0 && (
            <TableRow><TableCell colSpan={7} className="h-24 text-center text-sm text-muted-foreground">No entries yet — click Calculate to generate from approved attendance.</TableCell></TableRow>
          )}
          {entries.map((e) => (
            <TableRow key={e.id} className="cursor-pointer" onClick={() => openEntry(e)}>
              <TableCell>
                <div className="font-medium">{e.employee_name}</div>
                <div className="text-xs text-muted-foreground">{e.employee_code}</div>
              </TableCell>
              <TableCell className="capitalize">{e.wage_method}</TableCell>
              <TableCell className="text-right"><Currency amount={e.gross_earnings} /></TableCell>
              <TableCell className="text-right"><Currency amount={e.advances_recovered + e.deductions + e.statutory_pf + e.statutory_esi + e.statutory_pt + e.statutory_tds + e.other_recoveries} /></TableCell>
              <TableCell className="text-right"><Currency amount={e.net_pay} className="font-semibold" /></TableCell>
              <TableCell className="text-right"><Currency amount={e.paid_amount} /></TableCell>
              <TableCell><Badge variant={e.payment_status === 'paid' ? 'success' : e.payment_status === 'partial' ? 'warning' : 'outline'} className="capitalize">{e.payment_status}</Badge></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {selected && (
        <EntryDetailDialog
          entry={selected}
          adjustments={adjustments}
          advances={advances}
          accounts={accounts}
          locked={locked}
          open={!!selected}
          onOpenChange={(open) => !open && setSelected(null)}
        />
      )}
    </>
  );
}
