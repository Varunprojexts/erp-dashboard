import { z } from 'zod';

export const inventoryItemSchema = z.object({
  item_code: z.string().min(1, 'Required'),
  name: z.string().min(2, 'Required'),
  item_type: z.enum(['tool', 'consumable', 'asset']),
  category: z.string().optional().nullable(),
  brand_model: z.string().optional().nullable(),
  serial_number: z.string().optional().nullable(),
  unit: z.string().min(1, 'Required').default('nos'),
  reorder_level: z.coerce.number().min(0).default(0),
  purchase_price: z.coerce.number().min(0).optional().nullable(),
  current_value: z.coerce.number().min(0).optional().nullable(),
  supplier_vendor_id: z.string().uuid().optional().nullable(),
  purchase_date: z.string().optional().nullable(),
  warranty_expiry: z.string().optional().nullable(),
  storage_location: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  // Create-only: seeds opening stock via fn_receive_inventory right after
  // insert. Never used on edit — quantity only ever moves through a
  // recorded movement, per the spec's "no direct quantity edits" rule.
  initial_quantity: z.coerce.number().min(0).default(0),
});

export type InventoryItemFormValues = z.infer<typeof inventoryItemSchema>;

export const receiveInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  unit_cost: z.coerce.number().min(0).optional().nullable(),
  movement_date: z.string().optional().nullable(),
});
export type ReceiveInventoryFormValues = z.infer<typeof receiveInventorySchema>;

export const issueInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  target: z.enum(['project', 'employee']),
  project_id: z.string().uuid().optional().nullable(),
  employee_custodian_id: z.string().uuid().optional().nullable(),
  reason: z.string().optional().nullable(),
  override_negative_stock: z.coerce.boolean().default(false),
});
export type IssueInventoryFormValues = z.infer<typeof issueInventorySchema>;

export const returnInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  project_id: z.string().uuid().optional().nullable(),
  employee_custodian_id: z.string().uuid().optional().nullable(),
  reason: z.string().optional().nullable(),
});
export type ReturnInventoryFormValues = z.infer<typeof returnInventorySchema>;

export const consumeInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  project_id: z.string().uuid('Select a project'),
  reason: z.string().optional().nullable(),
  override_negative_stock: z.coerce.boolean().default(false),
});
export type ConsumeInventoryFormValues = z.infer<typeof consumeInventorySchema>;

export const transferInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  from_project_id: z.string().uuid().optional().nullable(),
  to_project_id: z.string().uuid('Select the destination project'),
  reason: z.string().optional().nullable(),
});
export type TransferInventoryFormValues = z.infer<typeof transferInventorySchema>;

export const adjustInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  direction: z.enum(['increase', 'decrease']),
  reason: z.string().min(1, 'A reason is required for every manual adjustment'),
});
export type AdjustInventoryFormValues = z.infer<typeof adjustInventorySchema>;

export const conditionInventorySchema = z.object({
  quantity: z.coerce.number().positive('Must be greater than zero'),
  movement_type: z.enum(['damaged', 'lost', 'retired', 'disposed', 'under_repair']),
  project_id: z.string().uuid().optional().nullable(),
  employee_custodian_id: z.string().uuid().optional().nullable(),
  reason: z.string().min(1, 'A reason is required'),
});
export type ConditionInventoryFormValues = z.infer<typeof conditionInventorySchema>;
