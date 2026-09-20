'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition } from 'react';
import { companySettingsSchema, type CompanySettingsFormValues } from '@/lib/validation/settings';
import { updateCompanySettings } from './actions';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import type { CompanySettings } from '@/lib/types/database';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function SettingsForm({ settings }: { settings: CompanySettings }) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  const form = useForm<CompanySettingsFormValues>({
    resolver: zodResolver(companySettingsSchema),
    defaultValues: {
      ...settings,
      email: settings.email ?? '',
      gst_rate_options: settings.gst_rate_options ?? [0, 5, 12, 18, 28],
    } as CompanySettingsFormValues,
  });

  function onSubmit(values: CompanySettingsFormValues) {
    startTransition(async () => {
      const result = await updateCompanySettings(values);
      if (result.success) {
        toast({ title: 'Settings saved', description: 'Company settings were updated.' });
      } else {
        toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <Tabs defaultValue="company">
          <TabsList>
            <TabsTrigger value="company">Company</TabsTrigger>
            <TabsTrigger value="banking">Banking</TabsTrigger>
            <TabsTrigger value="numbering">Numbering &amp; GST</TabsTrigger>
            <TabsTrigger value="payroll">Payroll Rules</TabsTrigger>
          </TabsList>

          <TabsContent value="company" className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="legal_name" render={({ field }) => (
              <FormItem><FormLabel>Legal name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="display_name" render={({ field }) => (
              <FormItem><FormLabel>Display name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="address_line1" render={({ field }) => (
              <FormItem><FormLabel>Address line 1</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="address_line2" render={({ field }) => (
              <FormItem><FormLabel>Address line 2</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="city" render={({ field }) => (
              <FormItem><FormLabel>City</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="state" render={({ field }) => (
              <FormItem>
                <FormLabel>Home state</FormLabel>
                <FormControl><Input {...field} value={field.value ?? ''} /></FormControl>
                <FormDescription>Used to decide CGST+SGST vs IGST on every invoice.</FormDescription>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="state_code" render={({ field }) => (
              <FormItem><FormLabel>State code (GST)</FormLabel><FormControl><Input {...field} value={field.value ?? ''} maxLength={2} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="pincode" render={({ field }) => (
              <FormItem><FormLabel>Pincode</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="gstin" render={({ field }) => (
              <FormItem><FormLabel>GSTIN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="pan" render={({ field }) => (
              <FormItem><FormLabel>PAN</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="phone" render={({ field }) => (
              <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="email" render={({ field }) => (
              <FormItem><FormLabel>Email</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="website" render={({ field }) => (
              <FormItem><FormLabel>Website</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="authorised_signatory_name" render={({ field }) => (
              <FormItem><FormLabel>Authorised signatory name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="authorised_signatory_designation" render={({ field }) => (
              <FormItem><FormLabel>Signatory designation</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
          </TabsContent>

          <TabsContent value="banking" className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="bank_name" render={({ field }) => (
              <FormItem><FormLabel>Bank name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="bank_account_name" render={({ field }) => (
              <FormItem><FormLabel>Account holder name</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="bank_account_no" render={({ field }) => (
              <FormItem><FormLabel>Account number</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="bank_ifsc" render={({ field }) => (
              <FormItem><FormLabel>IFSC</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="bank_branch" render={({ field }) => (
              <FormItem><FormLabel>Branch</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="upi_id" render={({ field }) => (
              <FormItem><FormLabel>UPI ID</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="default_payment_terms" render={({ field }) => (
              <FormItem className="sm:col-span-2"><FormLabel>Default payment terms text</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
            )} />
          </TabsContent>

          <TabsContent value="numbering" className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="gst_enabled" render={({ field }) => (
              <FormItem className="flex flex-row items-center justify-between rounded-md border p-3 sm:col-span-2">
                <div><FormLabel>GST enabled</FormLabel><FormDescription>Turn off only for a non-GST-registered entity.</FormDescription></div>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
              </FormItem>
            )} />
            <FormField control={form.control} name="default_gst_rate" render={({ field }) => (
              <FormItem><FormLabel>Default GST rate (%)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="default_quotation_validity_days" render={({ field }) => (
              <FormItem><FormLabel>Quotation validity (days)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="financial_year_start_month" render={({ field }) => (
              <FormItem>
                <FormLabel>Financial year starts</FormLabel>
                <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {MONTHS.map((m, i) => (
                      <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="invoice_prefix" render={({ field }) => (
              <FormItem><FormLabel>Invoice number prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="quotation_prefix" render={({ field }) => (
              <FormItem><FormLabel>Quotation number prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="purchase_order_prefix" render={({ field }) => (
              <FormItem><FormLabel>Purchase order prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="credit_note_prefix" render={({ field }) => (
              <FormItem><FormLabel>Credit note prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="employee_code_prefix" render={({ field }) => (
              <FormItem><FormLabel>Employee code prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="project_code_prefix" render={({ field }) => (
              <FormItem><FormLabel>Project code prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="item_code_prefix" render={({ field }) => (
              <FormItem><FormLabel>Inventory item code prefix</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
            )} />
          </TabsContent>

          <TabsContent value="payroll" className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="overtime_multiplier" render={({ field }) => (
              <FormItem><FormLabel>Overtime multiplier</FormLabel><FormControl><Input type="number" step="0.1" {...field} /></FormControl><FormDescription>e.g. 1.5 for time-and-a-half.</FormDescription><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="standard_working_hours_per_day" render={({ field }) => (
              <FormItem><FormLabel>Standard hours/day</FormLabel><FormControl><Input type="number" step="0.5" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="monthly_payroll_day_rule" render={({ field }) => (
              <FormItem>
                <FormLabel>Monthly payroll day rule</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="calendar_days">Actual calendar days in month</SelectItem>
                    <SelectItem value="fixed_26">Fixed 26 days</SelectItem>
                    <SelectItem value="fixed_30">Fixed 30 days</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="half_day_hours_threshold" render={({ field }) => (
              <FormItem><FormLabel>Half-day hours threshold</FormLabel><FormControl><Input type="number" step="0.5" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="half_day_pay_fraction" render={({ field }) => (
              <FormItem><FormLabel>Half-day pay fraction</FormLabel><FormControl><Input type="number" step="0.05" {...field} /></FormControl><FormDescription>0.5 = half pay for a half day.</FormDescription><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="low_stock_default_reorder_level" render={({ field }) => (
              <FormItem><FormLabel>Default low-stock reorder level</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
            )} />

            <div className="sm:col-span-2 grid gap-3 rounded-md border p-3">
              <p className="text-sm font-semibold">Statutory deductions (all default OFF — enable once your accountant confirms current rates)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField control={form.control} name="statutory_pf_enabled" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-md border p-2"><FormLabel>PF enabled</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="statutory_pf_employee_percent" render={({ field }) => (
                  <FormItem><FormLabel>PF employee %</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="statutory_esi_enabled" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-md border p-2"><FormLabel>ESI enabled</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="statutory_esi_employee_percent" render={({ field }) => (
                  <FormItem><FormLabel>ESI employee %</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="statutory_pt_enabled" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-md border p-2"><FormLabel>Professional tax enabled</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="statutory_tds_enabled" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-md border p-2"><FormLabel>TDS enabled</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl></FormItem>
                )} />
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end border-t pt-4">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save settings'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
