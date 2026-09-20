import { z } from 'zod';

export const DOCUMENT_RELATED_TABLES = [
  'company', 'customers', 'projects', 'employees', 'vendors', 'expenses',
  'purchase_orders', 'quotations', 'invoices', 'payments', 'inventory_items',
  'payroll_periods', 'project_progress_updates', 'leads',
] as const;

export const DOCUMENT_CATEGORIES = [
  'contracts', 'work_orders', 'drawings', 'ids', 'certificates', 'invoices',
  'receipts', 'site_photos', 'attendance_proof', 'payroll', 'compliance', 'other',
] as const;

export const documentMetaSchema = z.object({
  related_table: z.enum(DOCUMENT_RELATED_TABLES),
  related_id: z.string().uuid().optional().nullable(),
  category: z.enum(DOCUMENT_CATEGORIES).default('other'),
  description: z.string().optional().nullable(),
  tags: z.string().optional().nullable(), // comma-separated in the form, split before insert
  document_date: z.string().optional().nullable(),
  expiry_date: z.string().optional().nullable(),
}).refine((v) => v.related_table === 'company' || !!v.related_id, {
  message: 'This document type needs a related record.',
  path: ['related_id'],
});
export type DocumentMetaFormValues = z.infer<typeof documentMetaSchema>;
