'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { vendorSchema, type VendorFormValues } from '@/lib/validation/vendor';
import { createVendor, updateVendor } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import type { Vendor } from '@/lib/types/database';
import { Plus } from 'lucide-react';

export function VendorFormDialog({ vendor, trigger }: { vendor?: Vendor; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<VendorFormValues>({
    resolver: zodResolver(vendorSchema),
    // payment_terms_days has a schema default (so its form type is a plain
    // required number), but the database column allows null for older
    // records — coalesce here so an existing vendor with none on file can
    // still be opened for editing without failing the build's type check.
    defaultValues: vendor
      ? { ...vendor, payment_terms_days: vendor.payment_terms_days ?? 30 }
      : { legal_name: '', display_name: '', payment_terms_days: 30, status: 'active' },
  });

  function onSubmit(values: VendorFormValues) {
    startTransition(async () => {
      const result = vendor ? await updateVendor(vendor.id, values) : await createVendor(values);
      if (result.success) {
        toast({ title: vendor ? 'Vendor updated' : 'Vendor added' });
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
        {trigger ?? <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New vendor</Button>}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>{vendor ? 'Edit vendor' : 'New vendor'}</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="display_name" render={({ field }) => (
                <FormItem><FormLabel>Display name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="legal_name" render={({ field }) => (
                <FormItem><FormLabel>Legal name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="contact_person" render={({ field }) => (
                <FormItem><FormLabel>Contact person</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="phone" render={({ field }) => (
                <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem><FormLabel>Email</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="gstin" render={({ field }) => (
                <FormItem><FormLabel>GSTIN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="pan" render={({ field }) => (
                <FormItem><FormLabel>PAN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="payment_terms_days" render={({ field }) => (
                <FormItem><FormLabel>Payment terms (days)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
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
                </FormItem>
              )} />
            </div>
            <FormField control={form.control} name="materials_services_supplied" render={({ field }) => (
              <FormItem><FormLabel>Materials / services supplied</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />
            <FormField control={form.control} name="address" render={({ field }) => (
              <FormItem><FormLabel>Address</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : vendor ? 'Save changes' : 'Add vendor'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
