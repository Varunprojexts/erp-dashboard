import { z } from 'zod';

export const creditNoteItemSchema = z.object({
  description: z.string().min(1, 'Required'),
  hsn_sac: z.string().optional().nullable(),
  quantity: z.coerce.number().positive('Must be greater than 0'),
  rate: z.coerce.number().min(0),
  gst_rate: z.coerce.number().min(0).max(100).default(18),
});

export const creditNoteSchema = z.object({
  invoice_id: z.string().uuid('Select the invoice being credited'),
  credit_note_date: z.string().min(1),
  reason: z.string().min(3, 'A reason is required'),
  items: z.array(creditNoteItemSchema).min(1, 'Add at least one line item'),
});

export type CreditNoteFormValues = z.infer<typeof creditNoteSchema>;

export const cancelCreditNoteSchema = z.object({
  reason: z.string().min(3, 'A reason is required to cancel a credit note.'),
});
