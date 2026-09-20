'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { financialAccountSchema, type FinancialAccountFormValues } from '@/lib/validation/expense';
import { createFinancialAccount } from '../expenses/actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Plus } from 'lucide-react';

export function AccountFormDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<FinancialAccountFormValues>({
    resolver: zodResolver(financialAccountSchema),
    defaultValues: { name: '', account_type: 'bank', opening_balance: 0 },
  });

  function onSubmit(values: FinancialAccountFormValues) {
    startTransition(async () => {
      const result = await createFinancialAccount(values);
      if (result.success) {
        toast({ title: 'Account created' });
        setOpen(false);
        form.reset();
        router.refresh();
      } else {
        toast({ title: 'Could not create account', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New account</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New financial account</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="name" render={({ field }) => (
              <FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} placeholder="HDFC Current Account" /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="account_type" render={({ field }) => (
              <FormItem>
                <FormLabel>Type</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank</SelectItem>
                    <SelectItem value="upi">UPI</SelectItem>
                  </SelectContent>
                </Select>
              </FormItem>
            )} />
            {form.watch('account_type') === 'bank' && (
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="account_number" render={({ field }) => (
                  <FormItem><FormLabel>Account number</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="ifsc" render={({ field }) => (
                  <FormItem><FormLabel>IFSC</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
              </div>
            )}
            <FormField control={form.control} name="opening_balance" render={({ field }) => (
              <FormItem><FormLabel>Opening balance (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
