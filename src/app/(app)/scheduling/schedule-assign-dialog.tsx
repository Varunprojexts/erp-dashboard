'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { assignWorkerSchema, type AssignWorkerFormValues } from '@/lib/validation/project';
import { assignWorker, getEmployeeOptions } from '@/app/(app)/projects/actions';
import { getProjectOptions } from '@/app/(app)/attendance/actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { AlertTriangle, UserPlus } from 'lucide-react';

export function ScheduleAssignDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [employees, setEmployees] = useState<{ id: string; full_name: string; employee_code: string; trade: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<AssignWorkerFormValues>({
    resolver: zodResolver(assignWorkerSchema),
    defaultValues: {
      project_id: '', employee_id: '', trade: '', start_date: new Date().toISOString().slice(0, 10),
      accommodation_provided: false, conflict_override: false,
    },
  });

  useEffect(() => {
    if (open) {
      getEmployeeOptions().then(setEmployees);
      getProjectOptions().then(setProjects);
    }
  }, [open]);

  function onSubmit(values: AssignWorkerFormValues) {
    setConflictError(null);
    startTransition(async () => {
      const result = await assignWorker(values);
      if (result.success) {
        toast({ title: 'Worker assigned' });
        setOpen(false);
        form.reset({ project_id: '', employee_id: '', trade: '', start_date: new Date().toISOString().slice(0, 10), accommodation_provided: false, conflict_override: false });
        router.refresh();
      } else if (result.error.includes('overlapping assignment')) {
        setConflictError(result.error);
      } else {
        toast({ title: 'Could not assign worker', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><UserPlus className="h-4 w-4" /> New assignment</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Assign a worker</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {conflictError && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p>{conflictError}</p>
                  <label className="mt-2 flex items-center gap-2 text-foreground">
                    <input type="checkbox" checked={form.watch('conflict_override')} onChange={(e) => form.setValue('conflict_override', e.target.checked)} />
                    Confirm this exception anyway
                  </label>
                  {form.watch('conflict_override') && (
                    <Input className="mt-2" placeholder="Reason (required)" value={form.watch('conflict_override_reason') ?? ''} onChange={(e) => form.setValue('conflict_override_reason', e.target.value)} />
                  )}
                </div>
              </div>
            )}
            <FormField control={form.control} name="project_id" render={({ field }) => (
              <FormItem>
                <FormLabel>Project</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger></FormControl>
                  <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="employee_id" render={({ field }) => (
              <FormItem>
                <FormLabel>Employee</FormLabel>
                <Select value={field.value} onValueChange={(v) => { field.onChange(v); const emp = employees.find((e) => e.id === v); if (emp) form.setValue('trade', emp.trade); }}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger></FormControl>
                  <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name} · {e.employee_code}</SelectItem>)}</SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="trade" render={({ field }) => (
              <FormItem><FormLabel>Trade</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="start_date" render={({ field }) => (
                <FormItem><FormLabel>Start date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="end_date" render={({ field }) => (
                <FormItem><FormLabel>End date (optional)</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Assigning…' : 'Assign worker'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
