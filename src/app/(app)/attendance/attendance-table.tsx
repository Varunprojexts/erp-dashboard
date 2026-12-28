'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/status-badge';
import { useToast } from '@/components/ui/use-toast';
import { approveAttendance } from './actions';
import type { Attendance } from '@/lib/types/database';
import { CheckCircle2 } from 'lucide-react';

type Row = Attendance & { employee_name: string; employee_code: string; project_name: string };

export function AttendanceTable({ rows }: { rows: Row[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const unapproved = rows.filter((r) => !r.approved_at);
  const allUnapprovedSelected = unapproved.length > 0 && unapproved.every((r) => selected.has(r.id));

  function toggleAll() {
    if (allUnapprovedSelected) setSelected(new Set());
    else setSelected(new Set(unapproved.map((r) => r.id)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function approveSelected() {
    startTransition(async () => {
      const result = await approveAttendance(Array.from(selected));
      if (result.success) {
        toast({ title: `Approved ${result.data.approved} record(s)` });
        setSelected(new Set());
        router.refresh();
      } else {
        toast({ title: 'Could not approve', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <div className="glass rounded-lg border bg-card">
      {selected.size > 0 && (
        <div className="flex items-center justify-between border-b bg-primary/5 px-3 py-2">
          <span className="text-sm">{selected.size} selected</span>
          <Button size="sm" className="gap-1.5" disabled={pending} onClick={approveSelected}>
            <CheckCircle2 className="h-3.5 w-3.5" /> {pending ? 'Approving…' : 'Approve selected'}
          </Button>
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8"><Checkbox checked={allUnapprovedSelected} onCheckedChange={toggleAll} disabled={unapproved.length === 0} /></TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Worker</TableHead>
            <TableHead>Project</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Regular hrs</TableHead>
            <TableHead className="text-right">OT hrs</TableHead>
            <TableHead>Approved</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={8} className="h-24 text-center text-sm text-muted-foreground">No attendance records for this filter.</TableCell></TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                {!r.approved_at && <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleOne(r.id)} />}
              </TableCell>
              <TableCell>{new Date(r.attendance_date).toLocaleDateString('en-IN')}</TableCell>
              <TableCell>
                <div className="font-medium">{r.employee_name}</div>
                <div className="text-xs text-muted-foreground">{r.employee_code}</div>
              </TableCell>
              <TableCell>{r.project_name}</TableCell>
              <TableCell><StatusBadge status={r.status} /></TableCell>
              <TableCell className="text-right tabular-nums">{r.regular_hours}</TableCell>
              <TableCell className="text-right tabular-nums">{r.overtime_hours}</TableCell>
              <TableCell>
                {r.approved_at ? (
                  <span className="text-xs text-success">Approved</span>
                ) : (
                  <span className="text-xs text-muted-foreground">Pending</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
