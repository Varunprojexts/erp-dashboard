import { z } from 'zod';

export const paymentAllocationSchema = z.object({
  invoice_id: z.string().uuid(),
  amount: z.coerce.number().positive(),
});

export const paymentSchema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  payment_date: z.string().min(1),
  amount: z.coerce.number().positive('Must be greater than 0'),
  payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque', 'card', 'other']),
  financial_account_id: z.string().uuid().optional().nullable(),
  reference_number: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  allocations: z.array(paymentAllocationSchema).default([]),
});

export type PaymentFormValues = z.infer<typeof paymentSchema>;

export const customerAdvanceSchema = z.object({
  customer_id: z.string().uuid('Select a customer'),
  project_id: z.string().uuid().optional().nullable(),
  advance_date: z.string().min(1),
  amount: z.coerce.number().positive('Must be greater than 0'),
  payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque', 'card', 'other']),
  financial_account_id: z.string().uuid().optional().nullable(),
  reference_number: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type CustomerAdvanceFormValues = z.infer<typeof customerAdvanceSchema>;

export const applyAdvanceSchema = z.object({
  advance_id: z.string().uuid(),
  invoice_id: z.string().uuid(),
  amount: z.coerce.number().positive('Must be greater than 0'),
});
