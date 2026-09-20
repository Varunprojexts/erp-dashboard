'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { invoiceSchema, cancelInvoiceSchema } from '@/lib/validation/invoice';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { computeDocumentTotals, determineTaxType, splitGst, type TaxType } from '@/lib/calculations/gst';
import { roundCurrency } from '@/lib/calculations/currency';
import { toCsv } from '@/lib/csv/to-csv';
import { recordExport } from '@/lib/actions/record-export';
import type { Invoice } from '@/lib/types/database';

/** Exports every non-archived invoice for this org — the whole module's data, not just the current page/search/status filter. */
export async function exportInvoicesCsv(): Promise<ActionResult<{ csv: string; filename: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('invoices')
      .select('*, customers(display_name)')
      .eq('organization_id', profile.organization_id)
      .is('archived_at', null)
      .order('invoice_date', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []).map((row: any) => ({ ...(row as Invoice), customer_name: row.customers?.display_name ?? '—' }));
    const csv = toCsv(rows, [
      { header: 'Invoice number', value: (r) => r.invoice_number },
      { header: 'Customer', value: (r) => r.customer_name },
      { header: 'Invoice date', value: (r) => r.invoice_date },
      { header: 'Due date', value: (r) => r.due_date },
      { header: 'Status', value: (r) => r.status },
      { header: 'Tax type', value: (r) => r.tax_type },
      { header: 'Taxable value', value: (r) => r.taxable_value },
      { header: 'CGST', value: (r) => r.cgst_amount },
      { header: 'SGST', value: (r) => r.sgst_amount },
      { header: 'IGST', value: (r) => r.igst_amount },
      { header: 'Grand total', value: (r) => r.grand_total },
      { header: 'Amount paid', value: (r) => r.amount_paid },
      { header: 'Advance applied', value: (r) => r.advance_applied },
      { header: 'Credit applied', value: (r) => r.credit_applied },
      { header: 'Balance due', value: (r) => r.balance_due },
    ]);
    await recordExport(profile.organization_id, profile.id, 'invoices');
    return actionOk({ csv, filename: 'invoices.csv' });
  } catch (error) {
    return actionError(error, 'Could not export invoices.');
  }
}

export async function getInvoiceFormDefaults() {
  const { profile } = await getCurrentProfile();
  const settings = await getCompanySettings(profile.organization_id);
  return { companyState: settings.state ?? '' };
}

/** No dedicated "create invoice" RPC exists (same pattern as quotations/POs — see fn_convert_quotation_to_invoice for the only DB-side invoice insert). A standalone invoice not derived from a quotation is a plain multi-row insert computed here, using the same gst.ts math the conversion RPC now also uses after the header cgst/sgst/igst fix, so the two paths agree exactly. */
export async function createInvoice(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = invoiceSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const settings = await getCompanySettings(profile.organization_id);
    const { items, ...header } = parsed.data;

    const { data: customer, error: custError } = await supabase
      .from('customers')
      .select('display_name, billing_address_line1, billing_city, billing_state, billing_pincode, gstin')
      .eq('id', header.customer_id)
      .single();
    if (custError) throw custError;

    const autoTaxType = determineTaxType(settings.state ?? '', header.place_of_supply_state);
    const taxType: TaxType = header.tax_type_override ?? autoTaxType;

    const totals = computeDocumentTotals(
      items.map((i) => ({ quantity: i.quantity, rate: i.rate, discountPercent: i.discount_percent, gstRate: i.gst_rate })),
      taxType
    );

    const { data: invoice, error: invError } = await supabase
      .from('invoices')
      .insert({
        organization_id: profile.organization_id,
        invoice_date: header.invoice_date,
        due_date: header.due_date || null,
        customer_id: header.customer_id,
        project_id: header.project_id || null,
        billing_name: customer.display_name,
        billing_address: [customer.billing_address_line1, customer.billing_city].filter(Boolean).join(', ') || null,
        customer_gstin: customer.gstin,
        place_of_supply_state: header.place_of_supply_state,
        work_order_reference: header.work_order_reference || null,
        tax_type: taxType,
        status: 'draft',
        subtotal: totals.subtotal,
        discount_total: totals.discountTotal,
        taxable_value: totals.taxableValue,
        cgst_amount: totals.cgstAmount,
        sgst_amount: totals.sgstAmount,
        igst_amount: totals.igstAmount,
        tax_total: totals.taxTotal,
        round_off: totals.roundOff,
        grand_total: totals.grandTotal,
        notes: header.notes || null,
        tax_override_reason: header.tax_type_override ? header.tax_override_reason : null,
        created_by: profile.id,
        updated_by: profile.id,
      })
      .select('id')
      .single();
    if (invError) throw invError;

    const itemRows = items.map((item, idx) => {
      const gross = item.quantity * item.rate;
      const discount = roundCurrency(gross * (item.discount_percent / 100));
      const taxableValue = roundCurrency(gross - discount);
      const gstAmount = roundCurrency(taxableValue * (item.gst_rate / 100));
      const split = splitGst(gstAmount, taxType);
      return {
        organization_id: profile.organization_id,
        invoice_id: invoice.id,
        sr_no: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: item.quantity,
        unit: item.unit,
        rate: item.rate,
        discount_percent: item.discount_percent,
        taxable_value: taxableValue,
        gst_rate: item.gst_rate,
        cgst_amount: split.cgstAmount,
        sgst_amount: split.sgstAmount,
        igst_amount: split.igstAmount,
        total: roundCurrency(taxableValue + gstAmount),
      };
    });
    const { error: itemsError } = await supabase.from('invoice_items').insert(itemRows);
    if (itemsError) throw itemsError;

    revalidatePath('/invoices');
    return actionOk({ id: invoice.id as string });
  } catch (error) {
    return actionError(error, 'Could not create the invoice.');
  }
}

export async function issueInvoice(id: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_issue_invoice', { p_invoice_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/invoices');
    revalidatePath(`/invoices/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not issue this invoice.');
  }
}

/** Blocked by the DB itself once anything has been paid/applied against the invoice — the error message ("issue a credit note instead") is passed straight through to the UI. */
export async function cancelInvoice(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = cancelInvoiceSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'A reason is required.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_cancel_invoice', { p_invoice_id: id, p_reason: parsed.data.reason, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/invoices');
    revalidatePath(`/invoices/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not cancel this invoice.');
  }
}

export async function archiveInvoice(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('invoices').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('status', 'draft');
    if (error) throw error;
    revalidatePath('/invoices');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not remove this invoice. Only a draft invoice can be discarded.');
  }
}
