'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { inventoryItemSchema, type InventoryItemFormValues } from '@/lib/validation/inventory';
import { createInventoryItem, updateInventoryItem, getVendorOptions } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import type { InventoryItem } from '@/lib/types/database';
import { Plus } from 'lucide-react';

export function ItemFormDialog({ item, trigger }: { item?: InventoryItem; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [vendors, setVendors] = useState<{ id: string; display_name: string }[]>([]);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<InventoryItemFormValues>({
    resolver: zodResolver(inventoryItemSchema),
    defaultValues: item
      ? { ...item, initial_quantity: 0 }
      : { item_code: '', name: '', item_type: 'tool', unit: 'nos', reorder_level: 0, initial_quantity: 0 },
  });

  useEffect(() => {
    if (open) getVendorOptions().then(setVendors);
  }, [open]);

  function onSubmit(values: InventoryItemFormValues) {
    startTransition(async () => {
      const result = item ? await updateInventoryItem(item.id, values) : await createInventoryItem(values);
      if (result.success) {
        toast({ title: item ? 'Item updated' : 'Item added' });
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
        {trigger ?? <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New item</Button>}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>{item ? 'Edit inventory item' : 'New inventory item'}</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="item_code" render={({ field }) => (
                <FormItem><FormLabel>Item code</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="item_type" render={({ field }) => (
                <FormItem>
                  <FormLabel>Type</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="tool">Tool (returnable)</SelectItem>
                      <SelectItem value="consumable">Consumable</SelectItem>
                      <SelectItem value="asset">Asset</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="category" render={({ field }) => (
                <FormItem><FormLabel>Category</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="brand_model" render={({ field }) => (
                <FormItem><FormLabel>Brand / model</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="serial_number" render={({ field }) => (
                <FormItem><FormLabel>Serial number</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="unit" render={({ field }) => (
                <FormItem><FormLabel>Unit</FormLabel><FormControl><Input {...field} placeholder="nos, kg, litre…" /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="reorder_level" render={({ field }) => (
                <FormItem><FormLabel>Reorder level</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="purchase_price" render={({ field }) => (
                <FormItem><FormLabel>Purchase price (₹/unit)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="current_value" render={({ field }) => (
                <FormItem><FormLabel>Current value (₹/unit)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="supplier_vendor_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Supplier</FormLabel>
                  <Select value={field.value ?? undefined} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select vendor (optional)" /></SelectTrigger></FormControl>
                    <SelectContent>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.display_name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="storage_location" render={({ field }) => (
                <FormItem><FormLabel>Storage location</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="purchase_date" render={({ field }) => (
                <FormItem><FormLabel>Purchase date</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
              <FormField control={form.control} name="warranty_expiry" render={({ field }) => (
                <FormItem><FormLabel>Warranty expiry</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl></FormItem>
              )} />
            </div>

            {!item && (
              <FormField control={form.control} name="initial_quantity" render={({ field }) => (
                <FormItem>
                  <FormLabel>Opening quantity</FormLabel>
                  <FormControl><Input type="number" step="0.01" {...field} /></FormControl>
                  <FormDescription>Recorded as a stock receipt the moment this item is created. Leave at 0 to add stock later.</FormDescription>
                </FormItem>
              )} />
            )}

            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl></FormItem>
            )} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : item ? 'Save changes' : 'Add item'}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
