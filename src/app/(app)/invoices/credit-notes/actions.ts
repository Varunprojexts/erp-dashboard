'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { creditNoteSchema, cancelCreditNoteSchema } from '@/lib/validation/creditnote';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { computeDocumentTotals } from '@/lib/calculations/gst';
import { roundCurrency } from '@/lib/calculations/currency';
import { listEligibleInvoicesForCreditNote } from './queries';
import { listInvoiceItems } from '../queries';

export async function getCreditNoteFormOptions() {
  const { profile } = await getCurrentProfile();
  return { invoices: await listEligibleInvoicesForCreditNote(profile.organization_id) };
}

/** Prefills the line-item grid from the invoice being credited — a credit note usually corrects specific lines of what was billed, so starting from those (fully editable afterward) beats a blank form. */
export async function getInvoiceItemsForCreditNote(invoiceId: string) {
  const supabase = await createClient();
  const { data: invoice, error } = await supabase
    .from('invoices')
    .select('id, invoice_number, customer_id, project_id, balance_due, grand_total')
    .eq('id', invoiceId)
    .single();
  if (error) throw error;
  const items = await listInvoiceItems(invoiceId);
  return { invoice, items };
}

/**
 * No dedicated "create" RPC exists for credit notes either (same pattern as
 * quotations/invoices/POs): a plain header + line-item insert, computed here
 * with the same computeDocumentTotals(...,'exempt') used by quotations,
 * since credit_note_items has no CGST/SGST/IGST split columns — only a flat
 * gst_amount, matching the underlying table exactly (see 0003_commercial.sql).
 * The credit_note_number column has no DB-side default (unlike quotations'
 * and invoices' 'DRAFT-'||... default), so a placeholder in the same format
 * is generated here and later replaced by fn_issue_credit_note.
 */
export async function createCreditNote(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = creditNoteSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { items, invoice_id, ...header } = parsed.data;

    const { data: invoice, error: invError } = await supabase
      .from('invoices')
      .select('customer_id, project_id, status')
      .eq('id', invoice_id)
      .single();
    if (invError) throw invError;
    if (['draft', 'cancelled'].includes(invoice.status)) {
      return actionError(new Error(`Cannot raise a credit note against an invoice that is ${invoice.status}.`));
    }

    const totals = computeDocumentTotals(
      items.map((i) => ({ quantity: i.quantity, rate: i.rate, gstRate: i.gst_rate })),
      'exempt'
    );
    const draftNumber = `DRAFT-${crypto.randomUUID().slice(0, 8)}`;

    const { data: creditNote, error: cnError } = await supabase
      .from('credit_notes')
      .insert({
        organization_id: profile.organization_id,
        credit_note_number: draftNumber,
        invoice_id,
        customer_id: invoice.customer_id,
        project_id: invoice.project_id,
        credit_note_date: header.credit_note_date,
        reason: header.reason,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        grand_total: totals.grandTotal,
        status: 'draft',
        created_by: profile.id,
      })
      .select('id')
      .single();
    if (cnError) throw cnError;

    const itemRows = items.map((item) => {
      const taxableValue = roundCurrency(item.quantity * item.rate);
      const gstAmount = roundCurrency(taxableValue * (item.gst_rate / 100));
      return {
        organization_id: profile.organization_id,
        credit_note_id: creditNote.id,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: item.quantity,
        rate: item.rate,
        taxable_value: taxableValue,
        gst_rate: item.gst_rate,
        gst_amount: gstAmount,
        total: roundCurrency(taxableValue + gstAmount),
      };
    });
    const { error: itemsError } = await supabase.from('credit_note_items').insert(itemRows);
    if (itemsError) throw itemsError;

    revalidatePath('/invoices/credit-notes');
    revalidatePath(`/invoices/${invoice_id}`);
    return actionOk({ id: creditNote.id as string });
  } catch (error) {
    return actionError(error, 'Could not create the credit note.');
  }
}

export async function issueCreditNote(id: string, invoiceId: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_issue_credit_note', { p_credit_note_id: id, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/invoices/credit-notes');
    revalidatePath(`/invoices/credit-notes/${id}`);
    revalidatePath('/invoices');
    revalidatePath(`/invoices/${invoiceId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not issue this credit note.');
  }
}

export async function cancelCreditNote(id: string, invoiceId: string, raw: unknown): Promise<ActionResult> {
  const parsed = cancelCreditNoteSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'A reason is required.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_cancel_credit_note', {
      p_credit_note_id: id,
      p_reason: parsed.data.reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath('/invoices/credit-notes');
    revalidatePath(`/invoices/credit-notes/${id}`);
    revalidatePath('/invoices');
    revalidatePath(`/invoices/${invoiceId}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not cancel this credit note.');
  }
}
