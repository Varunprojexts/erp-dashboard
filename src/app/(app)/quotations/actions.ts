'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { quotationSchema } from '@/lib/validation/quotation';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { computeDocumentTotals } from '@/lib/calculations/gst';
import { roundCurrency } from '@/lib/calculations/currency';
import { listCustomerProjectsForDocuments } from './queries';

export async function getQuotationFormOptions() {
  const { profile } = await getCurrentProfile();
  const settings = await getCompanySettings(profile.organization_id);
  return {
    defaultValidityDays: settings.default_quotation_validity_days,
    defaultPaymentTerms: settings.default_payment_terms,
  };
}

export async function getCustomerProjectsForDocument(customerId: string) {
  return listCustomerProjectsForDocuments(customerId);
}

export async function createQuotation(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = quotationSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { items, ...header } = parsed.data;

    // Quotations carry a single flat gst_amount per line (no CGST/SGST/IGST
    // split — that only happens at invoice stage), so 'exempt' here is
    // just a no-op tax-type: it doesn't affect subtotal/taxable/tax_total,
    // only the split fields this table doesn't have.
    const totals = computeDocumentTotals(
      items.map((i) => ({ quantity: i.quantity, rate: i.rate, discountPercent: i.discount_percent, gstRate: i.gst_rate })),
      'exempt'
    );

    const { data: quotation, error: qError } = await supabase
      .from('quotations')
      .insert({
        organization_id: profile.organization_id,
        customer_id: header.customer_id,
        project_id: header.project_id || null,
        lead_id: header.lead_id || null,
        quotation_date: header.quotation_date,
        valid_until: header.valid_until || null,
        scope: header.scope || null,
        exclusions: header.exclusions || null,
        payment_terms: header.payment_terms || null,
        notes: header.notes || null,
        subtotal: totals.subtotal,
        discount_total: totals.discountTotal,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        round_off: totals.roundOff,
        grand_total: totals.grandTotal,
        created_by: profile.id,
        updated_by: profile.id,
      })
      .select('id')
      .single();
    if (qError) throw qError;

    const itemRows = items.map((item, idx) => {
      const gross = item.quantity * item.rate;
      const discount = roundCurrency(gross * (item.discount_percent / 100));
      const taxableValue = roundCurrency(gross - discount);
      const gstAmount = roundCurrency(taxableValue * (item.gst_rate / 100));
      return {
        organization_id: profile.organization_id,
        quotation_id: quotation.id,
        sr_no: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: item.quantity,
        unit: item.unit,
        rate: item.rate,
        discount_percent: item.discount_percent,
        taxable_value: taxableValue,
        gst_rate: item.gst_rate,
        gst_amount: gstAmount,
        total: roundCurrency(taxableValue + gstAmount),
      };
    });
    const { error: itemsError } = await supabase.from('quotation_items').insert(itemRows);
    if (itemsError) throw itemsError;

    revalidatePath('/quotations');
    return actionOk({ id: quotation.id as string });
  } catch (error) {
    return actionError(error, 'Could not create the quotation.');
  }
}

/** Draft-only edit: replaces the header and re-inserts every line item, matching the create path's totals math exactly. Blocked in the UI once a quotation has been sent — a sent quotation's number is already issued to the customer. */
export async function updateQuotation(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = quotationSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { items, ...header } = parsed.data;

    const totals = computeDocumentTotals(
      items.map((i) => ({ quantity: i.quantity, rate: i.rate, discountPercent: i.discount_percent, gstRate: i.gst_rate })),
      'exempt'
    );

    const { error: qError } = await supabase
      .from('quotations')
      .update({
        customer_id: header.customer_id,
        project_id: header.project_id || null,
        lead_id: header.lead_id || null,
        quotation_date: header.quotation_date,
        valid_until: header.valid_until || null,
        scope: header.scope || null,
        exclusions: header.exclusions || null,
        payment_terms: header.payment_terms || null,
        notes: header.notes || null,
        subtotal: totals.subtotal,
        discount_total: totals.discountTotal,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        round_off: totals.roundOff,
        grand_total: totals.grandTotal,
        updated_by: profile.id,
      })
      .eq('id', id)
      .eq('status', 'draft');
    if (qError) throw qError;

    const { error: deleteError } = await supabase.from('quotation_items').delete().eq('quotation_id', id);
    if (deleteError) throw deleteError;

    const itemRows = items.map((item, idx) => {
      const gross = item.quantity * item.rate;
      const discount = roundCurrency(gross * (item.discount_percent / 100));
      const taxableValue = roundCurrency(gross - discount);
      const gstAmount = roundCurrency(taxableValue * (item.gst_rate / 100));
      return {
        organization_id: profile.organization_id,
        quotation_id: id,
        sr_no: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: item.quantity,
        unit: item.unit,
        rate: item.rate,
        discount_percent: item.discount_percent,
        taxable_value: taxableValue,
        gst_rate: item.gst_rate,
        gst_amount: gstAmount,
        total: roundCurrency(taxableValue + gstAmount),
      };
    });
    const { error: itemsError } = await supabase.from('quotation_items').insert(itemRows);
    if (itemsError) throw itemsError;

    revalidatePath('/quotations');
    revalidatePath(`/quotations/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update the quotation.');
  }
}

export async function sendQuotation(id: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_send_quotation', { p_quotation_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/quotations');
    revalidatePath(`/quotations/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not send this quotation.');
  }
}

/** Plain status flips for the states no RPC governs (viewed/accepted/rejected/expired) — 'converted' is set only by fn_convert_quotation_to_invoice, never offered here. */
export async function markQuotationStatus(id: string, status: 'viewed' | 'accepted' | 'rejected' | 'expired'): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('quotations').update({ status, updated_by: profile.id }).eq('id', id);
    if (error) throw error;
    revalidatePath('/quotations');
    revalidatePath(`/quotations/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update quotation status.');
  }
}

export async function convertQuotationToInvoice(id: string): Promise<ActionResult<{ invoiceId: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_convert_quotation_to_invoice', { p_quotation_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/quotations');
    revalidatePath(`/quotations/${id}`);
    revalidatePath('/invoices');
    return actionOk({ invoiceId: data as string });
  } catch (error) {
    return actionError(error, 'Could not convert this quotation to an invoice.');
  }
}

export async function archiveQuotation(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('quotations').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('status', 'draft');
    if (error) throw error;
    revalidatePath('/quotations');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive this quotation. Only a draft quotation can be removed.');
  }
}
