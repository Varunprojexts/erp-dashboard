import { z } from 'zod';

export const quotationItemSchema = z.object({
  description: z.string().min(1, 'Required'),
  hsn_sac: z.string().optional().nullable(),
  quantity: z.coerce.number().positive('Must be greater than 0'),
  unit: z.string().min(1).default('nos'),
  rate: z.coerce.number().min(0),
  discount_percent: z.coerce.number().min(0).max(100).default(0),
  gst_rate: z.coerce.number().min(0).max(100).default(18),
});

export const quotationSchema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  project_id: z.string().uuid().optional().nullable(),
  lead_id: z.string().uuid().optional().nullable(),
  quotation_date: z.string().min(1),
  valid_until: z.string().optional().nullable(),
  scope: z.string().optional().nullable(),
  exclusions: z.string().optional().nullable(),
  payment_terms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  items: z.array(quotationItemSchema).min(1, 'Add at least one line item'),
});

export type QuotationFormValues = z.infer<typeof quotationSchema>;
export type QuotationItemFormValues = z.infer<typeof quotationItemSchema>;
