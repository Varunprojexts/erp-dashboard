/**
 * GST line-item and invoice/quotation totals math. Mirrors the logic in
 * supabase/migrations/0012_functions_finance.sql
 * (fn_convert_quotation_to_invoice's CGST/SGST/IGST split) exactly, so a
 * client-side preview (before the server round-trip) matches what will
 * actually be saved. The database function call is always the source of
 * truth for what's persisted — this module exists for instant UI feedback
 * and for the PDF renderer, not to replace server-side calculation.
 */
import { roundCurrency } from './currency';

export interface LineItemInput {
  quantity: number;
  rate: number;
  discountPercent?: number;
  gstRate: number;
}

export interface LineItemTotals {
  taxableValue: number;
  gstAmount: number;
  total: number;
}

/** One line's taxable value = (qty x rate) less any line discount, then GST on that. */
export function computeLineItemTotals(item: LineItemInput): LineItemTotals {
  const gross = item.quantity * item.rate;
  const discount = gross * ((item.discountPercent ?? 0) / 100);
  const taxableValue = roundCurrency(gross - discount);
  const gstAmount = roundCurrency(taxableValue * (item.gstRate / 100));
  return { taxableValue, gstAmount, total: roundCurrency(taxableValue + gstAmount) };
}

/** Same-state supply => CGST + SGST (split evenly); different state => IGST. */
export type TaxType = 'intra_state' | 'inter_state' | 'exempt';

export function determineTaxType(companyHomeState: string, placeOfSupplyState: string): TaxType {
  if (!companyHomeState || !placeOfSupplyState) return 'intra_state';
  return companyHomeState.trim().toLowerCase() === placeOfSupplyState.trim().toLowerCase()
    ? 'intra_state'
    : 'inter_state';
}

export interface GstSplit {
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export function splitGst(gstAmount: number, taxType: TaxType): GstSplit {
  if (taxType === 'inter_state') {
    return { cgstAmount: 0, sgstAmount: 0, igstAmount: roundCurrency(gstAmount) };
  }
  if (taxType === 'exempt') {
    return { cgstAmount: 0, sgstAmount: 0, igstAmount: 0 };
  }
  const half = roundCurrency(gstAmount / 2);
  // Put any 1-paisa rounding remainder on SGST so cgst+sgst always equals the
  // original gstAmount exactly (matches fn_convert_quotation_to_invoice).
  const sgst = roundCurrency(gstAmount - half);
  return { cgstAmount: half, sgstAmount: sgst, igstAmount: 0 };
}

export interface DocumentTotals {
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
}

/**
 * Rolls up a full set of line items into document-level totals, including
 * the round-off to the nearest rupee that Indian GST invoices conventionally
 * apply (round_off is stored separately so the line-item math stays exact
 * and auditable).
 */
export function computeDocumentTotals(items: LineItemInput[], taxType: TaxType): DocumentTotals {
  let subtotal = 0;
  let discountTotal = 0;
  let taxableValue = 0;
  let gstAmount = 0;

  for (const item of items) {
    const gross = item.quantity * item.rate;
    const discount = gross * ((item.discountPercent ?? 0) / 100);
    const line = computeLineItemTotals(item);
    subtotal += gross;
    discountTotal += discount;
    taxableValue += line.taxableValue;
    gstAmount += line.gstAmount;
  }

  subtotal = roundCurrency(subtotal);
  discountTotal = roundCurrency(discountTotal);
  taxableValue = roundCurrency(taxableValue);
  gstAmount = roundCurrency(gstAmount);

  const { cgstAmount, sgstAmount, igstAmount } = splitGst(gstAmount, taxType);
  const preRound = taxableValue + gstAmount;
  const rounded = Math.round(preRound);
  const roundOff = roundCurrency(rounded - preRound);

  return {
    subtotal,
    discountTotal,
    taxableValue,
    cgstAmount,
    sgstAmount,
    igstAmount,
    taxTotal: gstAmount,
    roundOff,
    grandTotal: roundCurrency(rounded),
  };
}

/** Invoice outstanding = invoice total - payments allocated - advances/credits applied (spec section 14). */
export function computeBalanceDue(grandTotal: number, amountPaid: number, advanceApplied: number): number {
  return roundCurrency(grandTotal - amountPaid - advanceApplied);
}
