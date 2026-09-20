import { z } from 'zod';

export const vendorSchema = z.object({
  legal_name: z.string().min(2, 'Required'),
  display_name: z.string().min(2, 'Required'),
  contact_person: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  materials_services_supplied: z.string().optional().nullable(),
  payment_terms_days: z.coerce.number().int().min(0).default(30),
  status: z.enum(['active', 'inactive']).default('active'),
});
export type VendorFormValues = z.infer<typeof vendorSchema>;

export const purchaseOrderItemSchema = z.object({
  inventory_item_id: z.string().uuid().optional().nullable(),
  description: z.string().min(1, 'Required'),
  quantity: z.coerce.number().positive('Must be greater than zero'),
  unit: z.string().min(1, 'Required').default('nos'),
  rate: z.coerce.number().min(0),
  tax_rate: z.coerce.number().min(0).max(100).default(18),
});
export type PurchaseOrderItemFormValues = z.infer<typeof purchaseOrderItemSchema>;

export const purchaseOrderSchema = z.object({
  vendor_id: z.string().uuid('Select a vendor'),
  project_id: z.string().uuid().optional().nullable(),
  po_date: z.string().min(1, 'Required'),
  expected_delivery_date: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  items: z.array(purchaseOrderItemSchema).min(1, 'Add at least one line item'),
});
export type PurchaseOrderFormValues = z.infer<typeof purchaseOrderSchema>;

export const receivePurchaseOrderSchema = z.object({
  receipt_date: z.string().optional().nullable(),
  receipt_number: z.string().optional().nullable(),
  invoice_reference: z.string().optional().nullable(),
  lines: z.array(z.object({
    purchase_order_item_id: z.string().uuid(),
    quantity_received: z.coerce.number().min(0),
    unit_cost: z.coerce.number().min(0).optional().nullable(),
  })).min(1),
});
export type ReceivePurchaseOrderFormValues = z.infer<typeof receivePurchaseOrderSchema>;
