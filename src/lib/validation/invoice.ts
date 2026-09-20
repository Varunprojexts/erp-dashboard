import { z } from 'zod';

export const invoiceItemSchema = z.object({
  description: z.string().min(1, 'Required'),
  hsn_sac: z.string().optional().nullable(),
  quantity: z.coerce.number().positive('Must be greater than 0'),
  unit: z.string().min(1).default('nos'),
  rate: z.coerce.number().min(0),
  discount_percent: z.coerce.number().min(0).max(100).default(0),
  gst_rate: z.coerce.number().min(0).max(100).default(18),
});

export const invoiceSchema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  project_id: z.string().uuid().optional().nullable(),
  invoice_date: z.string().min(1),
  due_date: z.string().optional().nullable(),
  work_order_reference: z.string().optional().nullable(),
  place_of_supply_state: z.string().min(1, 'Required — determines CGST+SGST vs IGST'),
  tax_type_override: z.enum(['intra_state', 'inter_state', 'exempt']).optional().nullable(),
  tax_override_reason: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  items: z.array(invoiceItemSchema).min(1, 'Add at least one line item'),
}).refine((v) => !v.tax_type_override || (v.tax_override_reason && v.tax_override_reason.trim().length > 0), {
  message: 'A reason is required when overriding the automatically determined tax type.',
  path: ['tax_override_reason'],
});

export type InvoiceFormValues = z.infer<typeof invoiceSchema>;

export const cancelInvoiceSchema = z.object({
  reason: z.string().min(3, 'A reason is required to cancel an invoice.'),
});
