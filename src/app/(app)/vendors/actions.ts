'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { vendorSchema, purchaseOrderSchema, receivePurchaseOrderSchema } from '@/lib/validation/vendor';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { roundCurrency } from '@/lib/calculations/currency';
import { listVendorOptionsForOrg, listInventoryItemOptions } from './queries';

export async function getVendorOptionsForOrg() {
  const { profile } = await getCurrentProfile();
  return listVendorOptionsForOrg(profile.organization_id);
}

export async function getInventoryItemOptions() {
  const { profile } = await getCurrentProfile();
  return listInventoryItemOptions(profile.organization_id);
}

export async function createVendor(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = vendorSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('vendors')
      .insert({ ...parsed.data, email: parsed.data.email || null, organization_id: profile.organization_id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/vendors');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create vendor.');
  }
}

export async function updateVendor(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = vendorSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('vendors').update({ ...parsed.data, email: parsed.data.email || null }).eq('id', id);
    if (error) throw error;
    revalidatePath('/vendors');
    revalidatePath(`/vendors/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update vendor.');
  }
}

export async function archiveVendor(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('vendors').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/vendors');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive vendor.');
  }
}

/**
 * Purchase orders have no dedicated "create" RPC (only the status
 * transitions — send/receive/pay — are transactional functions, per the
 * verified migration source). Totals are computed here from the line
 * items the same way fn_receive_purchase_order computes a receipt's
 * total: quantity * rate for the line, tax_amount on top, summed for the
 * PO. This is a plain multi-row insert (order row, then item rows, then
 * the computed totals written back) rather than a single RPC — acceptable
 * because a draft PO is not yet balance-sensitive; nothing else reads it
 * as authoritative until fn_send_purchase_order moves it out of draft.
 */
export async function createPurchaseOrder(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = purchaseOrderSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { items, ...header } = parsed.data;

    const lineTotals = items.map((item) => {
      const lineSubtotal = roundCurrency(item.quantity * item.rate);
      const taxAmount = roundCurrency((lineSubtotal * item.tax_rate) / 100);
      return { ...item, lineSubtotal, taxAmount, total: roundCurrency(lineSubtotal + taxAmount) };
    });
    const subtotal = roundCurrency(lineTotals.reduce((sum, l) => sum + l.lineSubtotal, 0));
    const taxTotal = roundCurrency(lineTotals.reduce((sum, l) => sum + l.taxAmount, 0));
    const grandTotal = roundCurrency(subtotal + taxTotal);

    const { data: po, error: poError } = await supabase
      .from('purchase_orders')
      .insert({
        organization_id: profile.organization_id,
        vendor_id: header.vendor_id,
        project_id: header.project_id || null,
        po_date: header.po_date,
        expected_delivery_date: header.expected_delivery_date || null,
        notes: header.notes || null,
        subtotal,
        tax_total: taxTotal,
        grand_total: grandTotal,
        created_by: profile.id,
        updated_by: profile.id,
      })
      .select('id')
      .single();
    if (poError) throw poError;

    const { error: itemsError } = await supabase.from('purchase_order_items').insert(
      lineTotals.map((l) => ({
        organization_id: profile.organization_id,
        purchase_order_id: po.id,
        inventory_item_id: l.inventory_item_id || null,
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        rate: l.rate,
        tax_rate: l.tax_rate,
        tax_amount: l.taxAmount,
        total: l.total,
      }))
    );
    if (itemsError) throw itemsError;

    revalidatePath('/vendors/purchase-orders');
    return actionOk({ id: po.id as string });
  } catch (error) {
    return actionError(error, 'Could not create the purchase order.');
  }
}

export async function sendPurchaseOrder(id: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_send_purchase_order', { p_po_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath(`/vendors/purchase-orders/${id}`);
    revalidatePath('/vendors/purchase-orders');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not send the purchase order to the vendor.');
  }
}

export async function receivePurchaseOrder(id: string, raw: unknown): Promise<ActionResult<{ receiptId: string }>> {
  const parsed = receivePurchaseOrderSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { data, error } = await supabase.rpc('fn_receive_purchase_order', {
      p_purchase_order_id: id,
      p_receipt_date: v.receipt_date || null,
      p_receipt_number: v.receipt_number || null,
      p_invoice_reference: v.invoice_reference || null,
      p_lines: v.lines,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/vendors/purchase-orders/${id}`);
    revalidatePath('/vendors/purchase-orders');
    revalidatePath('/inventory');
    return actionOk({ receiptId: data as string });
  } catch (error) {
    return actionError(error, 'Could not record the goods receipt.');
  }
}

export async function recordPurchasePayment(poId: string, receiptId: string, amount: number, accountId: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_record_purchase_payment', {
      p_purchase_receipt_id: receiptId,
      p_amount: amount,
      p_account_id: accountId,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/vendors/purchase-orders/${poId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not record the payment.');
  }
}
