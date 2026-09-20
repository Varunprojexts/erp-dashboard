'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import {
  inventoryItemSchema,
  issueInventorySchema,
  returnInventorySchema,
  consumeInventorySchema,
  transferInventorySchema,
  adjustInventorySchema,
  conditionInventorySchema,
  receiveInventorySchema,
} from '@/lib/validation/inventory';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { listVendorOptions } from './queries';

export async function getVendorOptions() {
  const { profile } = await getCurrentProfile();
  return listVendorOptions(profile.organization_id);
}

export async function createInventoryItem(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = inventoryItemSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { initial_quantity, ...itemFields } = parsed.data;

    const { data, error } = await supabase
      .from('inventory_items')
      .insert({ ...itemFields, organization_id: profile.organization_id, created_by: profile.id })
      .select('id')
      .single();
    if (error) throw error;

    if (initial_quantity > 0) {
      const { error: rpcError } = await supabase.rpc('fn_receive_inventory', {
        p_organization_id: profile.organization_id,
        p_inventory_item_id: data.id,
        p_quantity: initial_quantity,
        p_unit_cost: itemFields.purchase_price ?? null,
        p_related_purchase_receipt_id: null,
        p_movement_date: null,
        p_actor: profile.id,
      });
      if (rpcError) throw rpcError;
    }

    revalidatePath('/inventory');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create item — check the item code is unique.');
  }
}

export async function updateInventoryItem(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = inventoryItemSchema.omit({ initial_quantity: true }).safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('inventory_items').update({ ...parsed.data, updated_by: profile.id }).eq('id', id);
    if (error) throw error;
    revalidatePath('/inventory');
    revalidatePath(`/inventory/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update item.');
  }
}

export async function archiveInventoryItem(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { data: item } = await supabase.from('inventory_items').select('quantity_issued').eq('id', id).single();
    if (item && Number(item.quantity_issued) > 0) {
      return actionError(null, 'This item still has stock issued out. Return it before archiving.');
    }
    const { error } = await supabase.from('inventory_items').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive item.');
  }
}

export async function receiveInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = receiveInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_receive_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: parsed.data.quantity,
      p_unit_cost: parsed.data.unit_cost ?? null,
      p_related_purchase_receipt_id: null,
      p_movement_date: parsed.data.movement_date || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record stock receipt.');
  }
}

export async function issueInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = issueInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_issue_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_project_id: v.target === 'project' ? v.project_id ?? null : null,
      p_employee_custodian_id: v.target === 'employee' ? v.employee_custodian_id ?? null : null,
      p_override_negative_stock: v.override_negative_stock,
      p_reason: v.reason || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not issue stock.');
  }
}

export async function returnInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = returnInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_return_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_project_id: v.project_id ?? null,
      p_employee_custodian_id: v.employee_custodian_id ?? null,
      p_reason: v.reason || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record return.');
  }
}

export async function consumeInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = consumeInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_consume_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_project_id: v.project_id,
      p_override_negative_stock: v.override_negative_stock,
      p_reason: v.reason || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record consumption.');
  }
}

export async function transferInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = transferInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_transfer_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_from_project_id: v.from_project_id ?? null,
      p_to_project_id: v.to_project_id,
      p_reason: v.reason || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not transfer stock between projects.');
  }
}

export async function adjustInventory(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = adjustInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_adjust_inventory', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_direction: v.direction,
      p_reason: v.reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not apply the stock adjustment.');
  }
}

export async function markInventoryCondition(itemId: string, raw: unknown): Promise<ActionResult> {
  const parsed = conditionInventorySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_mark_inventory_condition', {
      p_organization_id: profile.organization_id,
      p_inventory_item_id: itemId,
      p_quantity: v.quantity,
      p_movement_type: v.movement_type,
      p_project_id: v.project_id ?? null,
      p_employee_custodian_id: v.employee_custodian_id ?? null,
      p_reason: v.reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/inventory/${itemId}`);
    revalidatePath('/inventory');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update the item condition.');
  }
}
