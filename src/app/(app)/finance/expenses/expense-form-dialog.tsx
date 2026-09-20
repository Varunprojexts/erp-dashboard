'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { expenseSchema, type ExpenseFormValues } from '@/lib/validation/expense';
import { createExpense, getExpenseFormOptions } from './actions';
import { getProjectOptions } from '@/app/(app)/attendance/actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Plus } from 'lucide-react';

export function ExpenseFormDialog() {
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(searchParams.get('new') === '1');
  const [pending, startTransition] = useTransition();
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; display_name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      expense_date: new Date().toISOString().slice(0, 10), amount: 0, category_id: '',
      project_id: searchParams.get('project') ?? null, tax_amount: 0, no_project_ack: false,
    },
  });

  useEffect(() => {
    if (open) {
      getExpenseFormOptions().then(({ categories, accounts, vendors }) => {
        setCategories(categories);
        setAccounts(accounts);
        setVendors(vendors);
      });
      getProjectOptions().then(setProjects);
    }
  }, [open]);

  function onSubmit(values: ExpenseFormValues) {
    startTransition(async () => {
      const result = await createExpense(values);
      if (result.success) {
        toast({ title: 'Expense recorded', description: 'Submitted for approval.' });
        setOpen(false);
        form.reset({ expense_date: new Date().toISOString().slice(0, 10), amount: 0, category_id: '', tax_amount: 0, no_project_ack: false });
        router.refresh();
      } else {
        toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New expense</Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>Record an expense</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="expense_date" render={({ field }) => (
                <FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="amount" render={({ field }) => (
                <FormItem><FormLabel>Amount (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="category_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger></FormControl>
                    <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="project_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Project</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                    <FormControl><SelectTrigger><SelectValue placeholder="No project" /></SelectTrigger></FormControl>
                    <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="vendor_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Vendor (optional)</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                    <FormControl><SelectTrigger><SelectValue placeholder="None" /></SelectTrigger></FormControl>
                    <SelectContent>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.display_name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="payee_name" render={({ field }) => (
                <FormItem><FormLabel>Payee name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="tax_amount" render={({ field }) => (
                <FormItem><FormLabel>Tax amount (₹, if any)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="payment_method" render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment method</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                      <SelectItem value="upi">UPI</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                      <SelectItem value="card">Card</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="paid_from_account_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Paid from account</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                    <FormControl><SelectTrigger><SelectValue placeholder="None yet" /></SelectTrigger></FormControl>
                    <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormItem>
              )} />
            </div>
            {!form.watch('project_id') && (
              <FormField control={form.control} name="no_project_ack" render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-md border border-warning/40 bg-warning/10 p-2.5">
                  <FormLabel>This is a genuine company-wide expense with no project</FormLabel>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                </FormItem>
              )} />
            )}
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Description</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Record expense'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
