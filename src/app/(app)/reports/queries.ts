import { createClient } from '@/lib/supabase/server';
import type { ProjectFinancials, CustomerReceivables, PayrollPeriod } from '@/lib/types/database';

export async function listProjectFinancials(organizationId: string, statusFilter?: string): Promise<ProjectFinancials[]> {
  const supabase = await createClient();
  let query = supabase.from('v_project_financials').select('*').eq('organization_id', organizationId);
  if (statusFilter) query = query.eq('status', statusFilter);
  const { data } = await query.order('project_name');
  return (data ?? []) as ProjectFinancials[];
}

export async function listCustomerReceivablesReport(organizationId: string): Promise<CustomerReceivables[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('v_customer_receivables')
    .select('*')
    .eq('organization_id', organizationId)
    .order('total_outstanding', { ascending: false });
  return (data ?? []) as CustomerReceivables[];
}

export interface GstSummaryRow {
  taxType: string;
  invoiceCount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  grandTotal: number;
}

/**
 * GST output-tax summary for issued/paid/overdue invoices dated within
 * [from, to] (inclusive) — never drafts or cancelled invoices, which were
 * never actually billed. Credit notes reduce output tax under ordinary GST
 * practice, so their tax impact for the same window is netted out
 * separately rather than folded silently into the invoice figures, so both
 * numbers stay individually traceable back to their own documents.
 */
export async function getGstSummary(organizationId: string, from: string, to: string) {
  const supabase = await createClient();
  const { data: invoiceRows } = await supabase
    .from('invoices')
    .select('tax_type, taxable_value, cgst_amount, sgst_amount, igst_amount, grand_total')
    .eq('organization_id', organizationId)
    .not('status', 'in', '(draft,cancelled)')
    .gte('invoice_date', from)
    .lte('invoice_date', to);

  const byType = new Map<string, GstSummaryRow>();
  for (const row of invoiceRows ?? []) {
    const key = row.tax_type;
    const acc = byType.get(key) ?? { taxType: key, invoiceCount: 0, taxableValue: 0, cgst: 0, sgst: 0, igst: 0, grandTotal: 0 };
    acc.invoiceCount += 1;
    acc.taxableValue += Number(row.taxable_value ?? 0);
    acc.cgst += Number(row.cgst_amount ?? 0);
    acc.sgst += Number(row.sgst_amount ?? 0);
    acc.igst += Number(row.igst_amount ?? 0);
    acc.grandTotal += Number(row.grand_total ?? 0);
    byType.set(key, acc);
  }

  const { data: creditNoteRows } = await supabase
    .from('credit_notes')
    .select('taxable_value, tax_total, grand_total')
    .eq('organization_id', organizationId)
    .eq('status', 'issued')
    .gte('credit_note_date', from)
    .lte('credit_note_date', to);

  const creditNotesTotal = (creditNoteRows ?? []).reduce(
    (acc, r) => ({
      taxableValue: acc.taxableValue + Number(r.taxable_value ?? 0),
      taxTotal: acc.taxTotal + Number(r.tax_total ?? 0),
      grandTotal: acc.grandTotal + Number(r.grand_total ?? 0),
      count: acc.count + 1,
    }),
    { taxableValue: 0, taxTotal: 0, grandTotal: 0, count: 0 }
  );

  const rows = Array.from(byType.values());
  const totals = rows.reduce(
    (acc, r) => ({
      invoiceCount: acc.invoiceCount + r.invoiceCount,
      taxableValue: acc.taxableValue + r.taxableValue,
      cgst: acc.cgst + r.cgst,
      sgst: acc.sgst + r.sgst,
      igst: acc.igst + r.igst,
      grandTotal: acc.grandTotal + r.grandTotal,
    }),
    { invoiceCount: 0, taxableValue: 0, cgst: 0, sgst: 0, igst: 0, grandTotal: 0 }
  );

  return {
    rows,
    totals,
    creditNotes: creditNotesTotal,
    netOutputTax: totals.cgst + totals.sgst + totals.igst - creditNotesTotal.taxTotal,
  };
}

export interface PayrollCostSummaryRow {
  period: PayrollPeriod;
  entryCount: number;
  grossEarnings: number;
  statutoryDeductions: number;
  netPay: number;
  paidAmount: number;
}

export async function getPayrollCostSummary(organizationId: string): Promise<PayrollCostSummaryRow[]> {
  const supabase = await createClient();
  const { data: periods } = await supabase
    .from('payroll_periods')
    .select('*')
    .eq('organization_id', organizationId)
    .order('start_date', { ascending: false })
    .limit(24);
  const periodRows = (periods ?? []) as PayrollPeriod[];
  if (periodRows.length === 0) return [];

  const { data: entries } = await supabase
    .from('payroll_entries')
    .select('payroll_period_id, gross_earnings, net_pay, paid_amount, statutory_pf, statutory_esi, statutory_pt, statutory_tds')
    .in('payroll_period_id', periodRows.map((p) => p.id));

  return periodRows.map((period) => {
    const rows = (entries ?? []).filter((e) => e.payroll_period_id === period.id);
    return {
      period,
      entryCount: rows.length,
      grossEarnings: rows.reduce((s, r) => s + Number(r.gross_earnings ?? 0), 0),
      statutoryDeductions: rows.reduce((s, r) => s + Number(r.statutory_pf ?? 0) + Number(r.statutory_esi ?? 0) + Number(r.statutory_pt ?? 0) + Number(r.statutory_tds ?? 0), 0),
      netPay: rows.reduce((s, r) => s + Number(r.net_pay ?? 0), 0),
      paidAmount: rows.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0),
    };
  });
}

export interface InventoryReconciliationRow {
  inventory_item_id: string;
  item_code: string;
  name: string;
  cached_on_hand: number;
  cached_issued: number;
  computed_on_hand: number;
  computed_issued: number;
  drift: boolean;
}

export async function listInventoryReconciliation(organizationId: string): Promise<InventoryReconciliationRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('v_inventory_reconciliation')
    .select('*')
    .eq('organization_id', organizationId)
    .order('item_code');
  return (data ?? []).map((r: any) => ({
    ...r,
    drift: Number(r.cached_on_hand) !== Number(r.computed_on_hand) || Number(r.cached_issued) !== Number(r.computed_issued),
  }));
}
