'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { projectSchema, type ProjectFormValues } from '@/lib/validation/project';
import { createProject, updateProject, suggestNextProjectCode, getCustomerOptions } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import type { Project } from '@/lib/types/database';
import { Plus } from 'lucide-react';

export function ProjectFormDialog({
  project,
  defaultCustomerId,
  trigger,
}: {
  project?: Project;
  defaultCustomerId?: string;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [customers, setCustomers] = useState<{ id: string; display_name: string }[]>([]);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: project ?? {
      project_code: '', project_name: '', customer_id: defaultCustomerId ?? '',
      place_of_supply_state: '', project_type: 'manpower_supply', status: 'draft',
      priority: 'medium', contract_value_excl_gst: 0, gst_rate: 18, planned_budget: 0,
      billing_method: 'fixed', retention_percent: 0,
    },
  });

  useEffect(() => {
    if (open) {
      getCustomerOptions().then(setCustomers);
      if (!project) {
        suggestNextProjectCode().then((code) => {
          if (!form.getValues('project_code')) form.setValue('project_code', code);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project]);

  function onSubmit(values: ProjectFormValues) {
    startTransition(async () => {
      // Split rather than sharing one `result` variable across both calls:
      // createProject returns { id }, updateProject returns nothing, and a
      // shared variable typed as the union of both loses the connection
      // between "which branch ran" and "which shape result.data has".
      if (project) {
        const result = await updateProject(project.id, values);
        if (result.success) {
          toast({ title: 'Project updated' });
          setOpen(false);
          form.reset();
          router.refresh();
        } else {
          toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
        }
      } else {
        const result = await createProject(values);
        if (result.success) {
          toast({ title: 'Project created' });
          setOpen(false);
          form.reset();
          router.refresh();
          router.push(`/projects/${result.data.id}`);
        } else {
          toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
        }
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New project</Button>}
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>{project ? 'Edit project' : 'New project'}</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="project_code" render={({ field }) => (
                <FormItem><FormLabel>Project code</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="project_name" render={({ field }) => (
                <FormItem><FormLabel>Project name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="customer_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select customer" /></SelectTrigger></FormControl>
                    <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.display_name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="project_type" render={({ field }) => (
                <FormItem>
                  <FormLabel>Project type</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="manpower_supply">Manpower supply</SelectItem>
                      <SelectItem value="fixed_price">Fixed price</SelectItem>
                      <SelectItem value="milestone">Milestone</SelectItem>
                      <SelectItem value="rate_quantity">Rate × quantity</SelectItem>
                      <SelectItem value="maintenance">Maintenance</SelectItem>
                      <SelectItem value="hybrid">Hybrid</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="site_city" render={({ field }) => (
                <FormItem><FormLabel>Site city</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="place_of_supply_state" render={({ field }) => (
                <FormItem><FormLabel>Place of supply (state)</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="status" render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {['draft', 'awaiting_approval', 'upcoming', 'active', 'on_hold', 'at_risk', 'completed', 'closed', 'cancelled'].map((s) => (
                        <SelectItem key={s} value={s} className="capitalize">{s.replace('_', ' ')}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="priority" render={({ field }) => (
                <FormItem>
                  <FormLabel>Priority</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="start_date" render={({ field }) => (
                <FormItem><FormLabel>Start date</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="planned_end_date" render={({ field }) => (
                <FormItem><FormLabel>Planned end date</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>

            <p className="text-sm font-semibold">Commercials</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="contract_value_excl_gst" render={({ field }) => (
                <FormItem><FormLabel>Contract value excl. GST (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="gst_rate" render={({ field }) => (
                <FormItem><FormLabel>GST rate (%)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="planned_budget" render={({ field }) => (
                <FormItem><FormLabel>Planned budget (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="billing_method" render={({ field }) => (
                <FormItem>
                  <FormLabel>Billing method</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="hourly">Hourly</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="milestone">Milestone</SelectItem>
                      <SelectItem value="quantity">Quantity</SelectItem>
                      <SelectItem value="fixed">Fixed</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="retention_percent" render={({ field }) => (
                <FormItem><FormLabel>Retention (%)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="payment_terms" render={({ field }) => (
                <FormItem><FormLabel>Payment terms</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            </div>

            <FormField control={form.control} name="scope_of_work" render={({ field }) => (
              <FormItem><FormLabel>Scope of work</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : project ? 'Save changes' : 'Create project'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
