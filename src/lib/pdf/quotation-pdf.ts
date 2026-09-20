import { PdfDoc, drawDocumentHeader, drawSignatoryFooter, formatMoneyForPdf, formatDateForPdf, MARGIN, type PdfCompanyInfo, type TableColumn } from './kit';
import type { Quotation, QuotationItem } from '@/lib/types/database';

export interface QuotationPdfData {
  company: PdfCompanyInfo;
  quotation: Quotation & { customer_name: string; project_name?: string | null; project_code?: string | null };
  items: QuotationItem[];
  customerAddress?: string | null;
  customerGstin?: string | null;
}

const COLUMNS: TableColumn[] = [
  { header: 'Sr', width: 25, align: 'center' },
  { header: 'Description', width: 165 },
  { header: 'HSN/SAC', width: 55, align: 'center' },
  { header: 'Qty', width: 40, align: 'right' },
  { header: 'Rate', width: 70, align: 'right' },
  { header: 'GST %', width: 40, align: 'right' },
  { header: 'Amount', width: 120, align: 'right' },
];

export async function generateQuotationPdf(data: QuotationPdfData): Promise<Uint8Array> {
  const { company, quotation, items } = data;
  const pdf = await PdfDoc.create();

  drawDocumentHeader(pdf, company, 'Quotation', quotation.quotation_number, [
    { label: 'Date', value: formatDateForPdf(quotation.quotation_date) },
    { label: 'Valid until', value: formatDateForPdf(quotation.valid_until) },
  ]);

  const contentWidth = 595.28 - MARGIN * 2;
  pdf.text('Quotation to', MARGIN, { size: 9, boldText: true });
  pdf.moveDown(13);
  pdf.text(quotation.customer_name, MARGIN, { size: 11, boldText: true });
  pdf.moveDown(14);
  if (data.customerAddress) {
    pdf.paragraph(data.customerAddress, MARGIN, contentWidth * 0.6, { size: 9 });
  }
  if (data.customerGstin) {
    pdf.text(`GSTIN: ${data.customerGstin}`, MARGIN, { size: 9 });
    pdf.moveDown(13);
  }
  if (quotation.project_name) {
    pdf.text(`Project: ${quotation.project_name}${quotation.project_code ? ` (${quotation.project_code})` : ''}`, MARGIN, { size: 9 });
    pdf.moveDown(13);
  }
  pdf.moveDown(8);

  const rows = items.map((it, idx) => [
    String(idx + 1),
    it.description,
    it.hsn_sac ?? '—',
    `${it.quantity} ${it.unit}`,
    formatMoneyForPdf(it.rate, false),
    `${it.gst_rate}%`,
    formatMoneyForPdf(it.total, false),
  ]);
  pdf.table(COLUMNS, rows);
  pdf.moveDown(12);

  const totalsWidth = 220;
  const totalsX = MARGIN + contentWidth - totalsWidth;
  pdf.keyValueRow('Subtotal', formatMoneyForPdf(quotation.subtotal), totalsX, totalsWidth);
  if (quotation.discount_total > 0) pdf.keyValueRow('Discount', formatMoneyForPdf(quotation.discount_total), totalsX, totalsWidth);
  pdf.keyValueRow('Taxable value', formatMoneyForPdf(quotation.taxable_value), totalsX, totalsWidth);
  pdf.keyValueRow('GST', formatMoneyForPdf(quotation.tax_total), totalsX, totalsWidth);
  pdf.hr({ width: totalsWidth });
  pdf.moveDown(6);
  pdf.keyValueRow('Grand total', formatMoneyForPdf(quotation.grand_total), totalsX, totalsWidth, { boldLabel: true, boldValue: true, size: 12 });
  pdf.moveDown(20);

  if (quotation.scope) {
    pdf.ensureSpace(30);
    pdf.text('Scope of work', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    pdf.paragraph(quotation.scope, MARGIN, contentWidth, { size: 9 });
    pdf.moveDown(10);
  }
  if (quotation.exclusions) {
    pdf.ensureSpace(30);
    pdf.text('Exclusions', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    pdf.paragraph(quotation.exclusions, MARGIN, contentWidth, { size: 9 });
    pdf.moveDown(10);
  }
  if (quotation.payment_terms) {
    pdf.ensureSpace(20);
    pdf.text(`Payment terms: ${quotation.payment_terms}`, MARGIN, { size: 9 });
    pdf.moveDown(20);
  }

  drawSignatoryFooter(pdf, company);
  return pdf.save();
}
