'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { employeeSchema, type EmployeeFormValues, TRADES } from '@/lib/validation/employee';
import { createEmployee, updateEmployee, suggestNextEmployeeCode } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import type { Employee } from '@/lib/types/database';
import { Plus } from 'lucide-react';

export function EmployeeFormDialog({ employee, trigger }: { employee?: Employee; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeSchema),
    defaultValues: employee ?? {
      employee_code: '', full_name: '', trade: '', employment_type: 'temporary',
      joining_date: new Date().toISOString().slice(0, 10), status: 'available',
      wage_method: 'daily', base_rate: 0, payment_preference: 'cash',
    },
  });

  useEffect(() => {
    if (!employee && open) {
      suggestNextEmployeeCode().then((code) => {
        if (!form.getValues('employee_code')) form.setValue('employee_code', code);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, employee]);

  function onSubmit(values: EmployeeFormValues) {
    startTransition(async () => {
      const result = employee ? await updateEmployee(employee.id, values) : await createEmployee(values);
      if (result.success) {
        toast({ title: employee ? 'Employee updated' : 'Employee added' });
        setOpen(false);
        form.reset();
        router.refresh();
      } else {
        toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New employee</Button>}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>{employee ? 'Edit employee' : 'New employee'}</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="employee_code" render={({ field }) => (
                <FormItem><FormLabel>Employee code</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="full_name" render={({ field }) => (
                <FormItem><FormLabel>Full name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="phone" render={({ field }) => (
                <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="trade" render={({ field }) => (
                <FormItem>
                  <FormLabel>Trade</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger></FormControl>
                    <SelectContent>{TRADES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="skill_level" render={({ field }) => (
                <FormItem>
                  <FormLabel>Skill level</FormLabel>
                  <Select value={field.value ?? undefined} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="helper">Helper</SelectItem>
                      <SelectItem value="semi_skilled">Semi-skilled</SelectItem>
                      <SelectItem value="skilled">Skilled</SelectItem>
                      <SelectItem value="highly_skilled">Highly skilled</SelectItem>
                      <SelectItem value="supervisor">Supervisor</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="employment_type" render={({ field }) => (
                <FormItem>
                  <FormLabel>Employment type</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="permanent">Permanent</SelectItem>
                      <SelectItem value="temporary">Temporary</SelectItem>
                      <SelectItem value="contract">Contract</SelectItem>
                      <SelectItem value="casual">Casual</SelectItem>
                      <SelectItem value="subcontracted">Subcontracted</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="joining_date" render={({ field }) => (
                <FormItem><FormLabel>Joining date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="status" render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="available">Available</SelectItem>
                      <SelectItem value="on_project">On project</SelectItem>
                      <SelectItem value="on_leave">On leave</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <p className="text-sm font-semibold">Wages</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="wage_method" render={({ field }) => (
                <FormItem>
                  <FormLabel>Wage method</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="hourly">Hourly</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="base_rate" render={({ field }) => (
                <FormItem><FormLabel>Base rate (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="payment_preference" render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment mode</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="bank">Bank transfer</SelectItem>
                      <SelectItem value="upi">UPI</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            {form.watch('payment_preference') === 'bank' && (
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField control={form.control} name="bank_account_name" render={({ field }) => (
                  <FormItem><FormLabel>Account holder</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="bank_account_no" render={({ field }) => (
                  <FormItem><FormLabel>Account no.</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="bank_ifsc" render={({ field }) => (
                  <FormItem><FormLabel>IFSC</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
              </div>
            )}
            {form.watch('payment_preference') === 'upi' && (
              <FormField control={form.control} name="upi_id" render={({ field }) => (
                <FormItem><FormLabel>UPI ID</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="aadhaar_last4" render={({ field }) => (
                <FormItem><FormLabel>Aadhaar (last 4 digits)</FormLabel><FormControl><Input {...field} value={field.value ?? ''} maxLength={4} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="pan_number" render={({ field }) => (
                <FormItem><FormLabel>PAN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : employee ? 'Save changes' : 'Add employee'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
