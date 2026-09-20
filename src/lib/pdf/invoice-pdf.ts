import { PdfDoc, drawDocumentHeader, drawSignatoryFooter, formatMoneyForPdf, formatDateForPdf, MARGIN, type PdfCompanyInfo, type TableColumn } from './kit';
import type { Invoice, InvoiceItem } from '@/lib/types/database';

export interface InvoicePdfData {
  company: PdfCompanyInfo;
  invoice: Invoice & { customer_name: string; project_name?: string | null; project_code?: string | null };
  items: InvoiceItem[];
  customerAddress?: string | null;
}

function columnsFor(taxType: string): TableColumn[] {
  if (taxType === 'intra_state') {
    return [
      { header: 'Sr', width: 20, align: 'center' },
      { header: 'Description', width: 130 },
      { header: 'HSN', width: 40, align: 'center' },
      { header: 'Qty', width: 35, align: 'right' },
      { header: 'Rate', width: 55, align: 'right' },
      { header: 'GST%', width: 30, align: 'right' },
      { header: 'CGST', width: 60, align: 'right' },
      { header: 'SGST', width: 60, align: 'right' },
      { header: 'Total', width: 85, align: 'right' },
    ];
  }
  return [
    { header: 'Sr', width: 20, align: 'center' },
    { header: 'Description', width: 160 },
    { header: 'HSN', width: 45, align: 'center' },
    { header: 'Qty', width: 40, align: 'right' },
    { header: 'Rate', width: 65, align: 'right' },
    { header: 'GST%', width: 35, align: 'right' },
    { header: 'IGST', width: 65, align: 'right' },
    { header: 'Total', width: 85, align: 'right' },
  ];
}

export async function generateInvoicePdf(data: InvoicePdfData): Promise<Uint8Array> {
  const { company, invoice, items } = data;
  const pdf = await PdfDoc.create();

  drawDocumentHeader(pdf, company, 'Tax Invoice', invoice.invoice_number, [
    { label: 'Invoice date', value: formatDateForPdf(invoice.invoice_date) },
    { label: 'Due date', value: formatDateForPdf(invoice.due_date) },
  ]);

  const contentWidth = 595.28 - MARGIN * 2;
  pdf.text('Billed to', MARGIN, { size: 9, boldText: true });
  pdf.moveDown(13);
  pdf.text(invoice.billing_name || invoice.customer_name, MARGIN, { size: 11, boldText: true });
  pdf.moveDown(14);
  if (data.customerAddress) pdf.paragraph(data.customerAddress, MARGIN, contentWidth * 0.6, { size: 9 });
  if (invoice.customer_gstin) { pdf.text(`GSTIN: ${invoice.customer_gstin}`, MARGIN, { size: 9 }); pdf.moveDown(13); }
  pdf.text(`Place of supply: ${invoice.place_of_supply_state}`, MARGIN, { size: 9 });
  pdf.moveDown(13);
  if (invoice.project_name) {
    pdf.text(`Project: ${invoice.project_name}${invoice.project_code ? ` (${invoice.project_code})` : ''}`, MARGIN, { size: 9 });
    pdf.moveDown(13);
  }
  if (invoice.work_order_reference) {
    pdf.text(`Work order ref: ${invoice.work_order_reference}`, MARGIN, { size: 9 });
    pdf.moveDown(13);
  }
  pdf.moveDown(8);

  const columns = columnsFor(invoice.tax_type);
  const intra = invoice.tax_type === 'intra_state';
  const rows = items.map((it, idx) => {
    const base = [String(idx + 1), it.description, it.hsn_sac ?? '—', `${it.quantity} ${it.unit}`, formatMoneyForPdf(it.rate, false), `${it.gst_rate}%`];
    if (intra) return [...base, formatMoneyForPdf(it.cgst_amount, false), formatMoneyForPdf(it.sgst_amount, false), formatMoneyForPdf(it.total, false)];
    return [...base, formatMoneyForPdf(it.igst_amount, false), formatMoneyForPdf(it.total, false)];
  });
  pdf.table(columns, rows);
  pdf.moveDown(12);

  const totalsWidth = 220;
  const totalsX = MARGIN + contentWidth - totalsWidth;
  pdf.keyValueRow('Subtotal', formatMoneyForPdf(invoice.subtotal), totalsX, totalsWidth);
  if (invoice.discount_total > 0) pdf.keyValueRow('Discount', formatMoneyForPdf(invoice.discount_total), totalsX, totalsWidth);
  pdf.keyValueRow('Taxable value', formatMoneyForPdf(invoice.taxable_value), totalsX, totalsWidth);
  if (intra) {
    pdf.keyValueRow('CGST', formatMoneyForPdf(invoice.cgst_amount), totalsX, totalsWidth);
    pdf.keyValueRow('SGST', formatMoneyForPdf(invoice.sgst_amount), totalsX, totalsWidth);
  } else if (invoice.tax_type === 'inter_state') {
    pdf.keyValueRow('IGST', formatMoneyForPdf(invoice.igst_amount), totalsX, totalsWidth);
  }
  if (invoice.round_off !== 0) pdf.keyValueRow('Round off', formatMoneyForPdf(invoice.round_off), totalsX, totalsWidth);
  pdf.hr({ width: totalsWidth });
  pdf.moveDown(6);
  pdf.keyValueRow('Grand total', formatMoneyForPdf(invoice.grand_total), totalsX, totalsWidth, { boldLabel: true, boldValue: true, size: 12 });
  pdf.moveDown(6);
  if (invoice.amount_paid > 0) pdf.keyValueRow('Amount paid', formatMoneyForPdf(invoice.amount_paid), totalsX, totalsWidth);
  if (invoice.advance_applied > 0) pdf.keyValueRow('Advance applied', formatMoneyForPdf(invoice.advance_applied), totalsX, totalsWidth);
  if (invoice.credit_applied > 0) pdf.keyValueRow('Credit applied', formatMoneyForPdf(invoice.credit_applied), totalsX, totalsWidth);
  pdf.keyValueRow('Balance due', formatMoneyForPdf(invoice.balance_due), totalsX, totalsWidth, { boldLabel: true, boldValue: true });
  pdf.moveDown(16);

  if (invoice.tax_override_reason) {
    pdf.ensureSpace(20);
    pdf.text(`Tax type manually overridden: ${invoice.tax_override_reason}`, MARGIN, { size: 8 });
    pdf.moveDown(16);
  }
  if (invoice.notes) {
    pdf.ensureSpace(30);
    pdf.text('Notes', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    pdf.paragraph(invoice.notes, MARGIN, contentWidth, { size: 9 });
    pdf.moveDown(10);
  }

  drawSignatoryFooter(pdf, company, { showBankDetails: true });
  return pdf.save();
}
