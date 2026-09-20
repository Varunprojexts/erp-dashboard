'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { assignWorkerSchema, type AssignWorkerFormValues } from '@/lib/validation/project';
import { assignWorker, getEmployeeOptions } from '../actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { AlertTriangle, UserPlus } from 'lucide-react';

interface EmployeeOption {
  id: string; full_name: string; employee_code: string; trade: string; wage_method: string; base_rate: number;
}

export function AssignWorkerDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<AssignWorkerFormValues>({
    resolver: zodResolver(assignWorkerSchema),
    defaultValues: {
      project_id: projectId, employee_id: '', trade: '', start_date: new Date().toISOString().slice(0, 10),
      accommodation_provided: false, conflict_override: false,
    },
  });

  useEffect(() => {
    if (open) getEmployeeOptions().then(setEmployees);
  }, [open]);

  const selectedEmployeeId = form.watch('employee_id');
  useEffect(() => {
    const emp = employees.find((e) => e.id === selectedEmployeeId);
    if (emp && !form.getValues('trade')) form.setValue('trade', emp.trade);
  }, [selectedEmployeeId, employees, form]);

  function onSubmit(values: AssignWorkerFormValues) {
    setConflictError(null);
    startTransition(async () => {
      const result = await assignWorker(values);
      if (result.success) {
        toast({ title: 'Worker assigned' });
        setOpen(false);
        form.reset({ project_id: projectId, employee_id: '', trade: '', start_date: new Date().toISOString().slice(0, 10), accommodation_provided: false, conflict_override: false });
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
        <Button size="sm" className="gap-1.5"><UserPlus className="h-4 w-4" /> Assign worker</Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>Assign a worker to this project</DialogTitle></DialogHeader>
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
                    <Input
                      className="mt-2"
                      placeholder="Reason for the override (required)"
                      value={form.watch('conflict_override_reason') ?? ''}
                      onChange={(e) => form.setValue('conflict_override_reason', e.target.value)}
                    />
                  )}
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="employee_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Employee</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {employees.map((e) => (
                        <SelectItem key={e.id} value={e.id}>{e.full_name} · {e.employee_code} ({e.trade})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="trade" render={({ field }) => (
                <FormItem><FormLabel>Trade for this assignment</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="start_date" render={({ field }) => (
                <FormItem><FormLabel>Start date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="end_date" render={({ field }) => (
                <FormItem><FormLabel>End date (optional)</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="shift" render={({ field }) => (
                <FormItem><FormLabel>Shift</FormLabel><FormControl><Input {...field} value={field.value ?? ''} placeholder="Day / Night" /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="billing_rate" render={({ field }) => (
                <FormItem><FormLabel>Billing rate to customer (₹, optional)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            </div>
            <p className="text-sm font-semibold">Wage override (leave blank to use the employee&apos;s default rate)</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="wage_method_override" render={({ field }) => (
                <FormItem>
                  <FormLabel>Wage method</FormLabel>
                  <Select value={field.value ?? undefined} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Default" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="hourly">Hourly</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="wage_rate_override" render={({ field }) => (
                <FormItem><FormLabel>Rate (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="accommodation_provided" render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-md border p-2.5">
                <div><FormLabel>Accommodation provided</FormLabel><FormDescription>For cost-allocation reporting.</FormDescription></div>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
              </FormItem>
            )} />
            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />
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
