'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { getProjectOptions, getRoster, bulkMarkAttendance } from './actions';
import { ATTENDANCE_STATUSES } from '@/lib/validation/attendance';
import { CalendarCheck } from 'lucide-react';

interface RosterRow {
  assignment_id: string; employee_id: string; employee_name: string; employee_code: string; trade: string; shift: string | null;
  existing: { status: string; regular_hours: number; overtime_hours: number } | null;
}

export function BulkEntryDialog() {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const [projectId, setProjectId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open) getProjectOptions().then(setProjects);
  }, [open]);

  useEffect(() => {
    if (!projectId || !date) {
      setRoster([]);
      return;
    }
    setLoadingRoster(true);
    getRoster(projectId, date).then((r) => {
      setRoster(r);
      setStatuses(Object.fromEntries(r.map((row) => [row.employee_id, row.existing?.status ?? 'present'])));
      setLoadingRoster(false);
    });
  }, [projectId, date]);

  function submit() {
    startTransition(async () => {
      const rows = roster.map((r) => ({
        employee_id: r.employee_id,
        project_id: projectId,
        assignment_id: r.assignment_id,
        attendance_date: date,
        status: statuses[r.employee_id] as any,
        shift: r.shift,
        override_hours: false,
      }));
      const result = await bulkMarkAttendance(rows);
      if (result.success) {
        const { saved, failed } = result.data;
        if (failed.length === 0) {
          toast({ title: `Saved attendance for ${saved} worker(s)` });
          setOpen(false);
        } else {
          toast({ title: `Saved ${saved}, ${failed.length} failed`, description: failed.map((f) => f.error).join('; '), variant: 'destructive' });
        }
        router.refresh();
      } else {
        toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><CalendarCheck className="h-4 w-4" /> Bulk mark attendance</Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>Bulk mark attendance</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>
                  {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
            </div>
          </div>

          {loadingRoster && <p className="text-sm text-muted-foreground">Loading roster…</p>}
          {!loadingRoster && projectId && roster.length === 0 && (
            <p className="text-sm text-muted-foreground">No active workers assigned to this project.</p>
          )}
          {roster.length > 0 && (
            <div className="max-h-96 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Worker</TableHead><TableHead>Trade</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {roster.map((r) => (
                    <TableRow key={r.employee_id}>
                      <TableCell>
                        <div className="font-medium">{r.employee_name}</div>
                        <div className="text-xs text-muted-foreground">{r.employee_code}</div>
                      </TableCell>
                      <TableCell>{r.trade}</TableCell>
                      <TableCell>
                        <Select value={statuses[r.employee_id]} onValueChange={(v) => setStatuses((s) => ({ ...s, [r.employee_id]: v }))}>
                          <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {ATTENDANCE_STATUSES.map((s) => (
                              <SelectItem key={s} value={s} className="capitalize">{s.replace('_', ' ')}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="button" disabled={roster.length === 0 || pending} onClick={submit}>
            {pending ? 'Saving…' : `Save attendance for ${roster.length} worker(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
