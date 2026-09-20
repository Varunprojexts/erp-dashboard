'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { customerSchema, type CustomerFormValues } from '@/lib/validation/customer';
import { createCustomer, updateCustomer, checkDuplicateCustomers } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import type { Customer } from '@/lib/types/database';
import { AlertTriangle, Plus } from 'lucide-react';

export function CustomerFormDialog({
  customer,
  trigger,
  onSaved,
}: {
  customer?: Customer;
  trigger?: React.ReactNode;
  onSaved?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [duplicates, setDuplicates] = useState<{ id: string; display_name: string; legal_name: string; gstin: string | null }[]>([]);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    // billing_state is required (non-nullable) by customerSchema, but the
    // database column allows null for older/incomplete records — coalesce
    // it here so an existing customer with no state on file can still be
    // opened for editing instead of failing TypeScript's build-time check.
    defaultValues: customer
      ? { ...customer, billing_state: customer.billing_state ?? '' }
      : {
          legal_name: '', display_name: '', billing_state: '', shipping_same_as_billing: true,
          payment_terms_days: 30, credit_period_days: 30, opening_balance: 0, status: 'active',
        },
  });

  const displayName = form.watch('display_name');
  const gstin = form.watch('gstin');
  const shippingSame = form.watch('shipping_same_as_billing');

  useEffect(() => {
    if (customer || !open) return;
    const t = setTimeout(async () => {
      if (displayName && displayName.length >= 3) {
        setDuplicates(await checkDuplicateCustomers(displayName, gstin));
      } else {
        setDuplicates([]);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayName, gstin, open, customer]);

  function onSubmit(values: CustomerFormValues) {
    startTransition(async () => {
      // Split rather than sharing one `result` variable: createCustomer
      // returns { id }, updateCustomer returns nothing, and a shared
      // variable typed as the union of both loses the connection between
      // "which branch ran" and "which shape result.data has" — TypeScript
      // can't know result.data is defined here even though it always is.
      if (customer) {
        const result = await updateCustomer(customer.id, values);
        if (result.success) {
          toast({ title: 'Customer updated' });
          setOpen(false);
          form.reset();
          router.refresh();
        } else {
          toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
        }
      } else {
        const result = await createCustomer(values);
        if (result.success) {
          toast({ title: 'Customer created' });
          setOpen(false);
          form.reset();
          router.refresh();
          onSaved?.(result.data.id);
        } else {
          toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
        }
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" className="gap-1.5">
            <Plus className="h-4 w-4" /> New customer
          </Button>
        )}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{customer ? 'Edit customer' : 'New customer'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {duplicates.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                <div>
                  <p className="font-medium text-foreground">Possible existing match:</p>
                  <ul className="mt-0.5 list-disc pl-4 text-foreground/80">
                    {duplicates.map((d) => (
                      <li key={d.id}>{d.display_name} ({d.legal_name}){d.gstin ? ` — ${d.gstin}` : ''}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="legal_name" render={({ field }) => (
                <FormItem><FormLabel>Legal name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="display_name" render={({ field }) => (
                <FormItem><FormLabel>Display name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="gstin" render={({ field }) => (
                <FormItem><FormLabel>GSTIN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} placeholder="27AAAAA0000A1Z5" /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="pan" render={({ field }) => (
                <FormItem><FormLabel>PAN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>

            <p className="text-sm font-semibold">Billing address</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="billing_address_line1" render={({ field }) => (
                <FormItem className="sm:col-span-2"><FormLabel>Address line 1</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="billing_city" render={({ field }) => (
                <FormItem><FormLabel>City</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="billing_state" render={({ field }) => (
                <FormItem><FormLabel>State</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormDescription>Drives CGST+SGST vs IGST on invoices to this customer.</FormDescription><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="billing_state_code" render={({ field }) => (
                <FormItem><FormLabel>State code</FormLabel><FormControl><Input {...field} value={field.value ?? ''} maxLength={2} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="billing_pincode" render={({ field }) => (
                <FormItem><FormLabel>Pincode</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>

            <FormField control={form.control} name="shipping_same_as_billing" render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-md border p-2.5">
                <FormLabel>Shipping same as billing</FormLabel>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
              </FormItem>
            )} />
            {!shippingSame && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="shipping_address_line1" render={({ field }) => (
                  <FormItem className="sm:col-span-2"><FormLabel>Shipping address</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="shipping_city" render={({ field }) => (
                  <FormItem><FormLabel>City</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="shipping_state" render={({ field }) => (
                  <FormItem><FormLabel>State</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="shipping_pincode" render={({ field }) => (
                  <FormItem><FormLabel>Pincode</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
                )} />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="payment_terms_days" render={({ field }) => (
                <FormItem><FormLabel>Payment terms (days)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="credit_period_days" render={({ field }) => (
                <FormItem><FormLabel>Credit period (days)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="opening_balance" render={({ field }) => (
                <FormItem><FormLabel>Opening balance (₹)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="status" render={({ field }) => (
              <FormItem>
                <FormLabel>Status</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : customer ? 'Save changes' : 'Create customer'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
