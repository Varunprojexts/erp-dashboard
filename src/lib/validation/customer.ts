import { z } from 'zod';

export const customerSchema = z.object({
  legal_name: z.string().min(2, 'Required'),
  display_name: z.string().min(2, 'Required'),
  gstin: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/.test(v), 'GSTIN should be 15 characters'),
  pan: z.string().optional().nullable(),
  billing_address_line1: z.string().optional().nullable(),
  billing_address_line2: z.string().optional().nullable(),
  billing_city: z.string().optional().nullable(),
  billing_state: z.string().min(1, 'Required — determines GST type on invoices for this customer'),
  billing_state_code: z.string().max(2).optional().nullable(),
  billing_pincode: z.string().optional().nullable(),
  shipping_same_as_billing: z.coerce.boolean().default(true),
  shipping_address_line1: z.string().optional().nullable(),
  shipping_address_line2: z.string().optional().nullable(),
  shipping_city: z.string().optional().nullable(),
  shipping_state: z.string().optional().nullable(),
  shipping_pincode: z.string().optional().nullable(),
  payment_terms_days: z.coerce.number().int().min(0).default(30),
  credit_period_days: z.coerce.number().int().min(0).default(30),
  opening_balance: z.coerce.number().default(0),
  status: z.enum(['active', 'inactive']).default('active'),
  notes: z.string().optional().nullable(),
});

export type CustomerFormValues = z.infer<typeof customerSchema>;

export const customerContactSchema = z.object({
  customer_id: z.string().uuid(),
  name: z.string().min(1, 'Required'),
  designation: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  is_primary: z.coerce.boolean().default(false),
  notes: z.string().optional().nullable(),
});

export type CustomerContactFormValues = z.infer<typeof customerContactSchema>;
