import { PdfDoc, drawDocumentHeader, drawSignatoryFooter, formatMoneyForPdf, formatDateForPdf, MARGIN, type PdfCompanyInfo, type TableColumn } from './kit';
import type { PurchaseOrder, PurchaseOrderItem } from '@/lib/types/database';

export interface PurchaseOrderPdfData {
  company: PdfCompanyInfo;
  po: PurchaseOrder & { vendor_name: string; project_name?: string | null };
  items: PurchaseOrderItem[];
  vendorAddress?: string | null;
  vendorGstin?: string | null;
}

const COLUMNS: TableColumn[] = [
  { header: 'Sr', width: 25, align: 'center' },
  { header: 'Description', width: 180 },
  { header: 'Qty', width: 40, align: 'right' },
  { header: 'Unit', width: 50, align: 'center' },
  { header: 'Rate', width: 65, align: 'right' },
  { header: 'Tax %', width: 35, align: 'right' },
  { header: 'Tax amt', width: 60, align: 'right' },
  { header: 'Total', width: 60, align: 'right' },
];

export async function generatePurchaseOrderPdf(data: PurchaseOrderPdfData): Promise<Uint8Array> {
  const { company, po, items } = data;
  const pdf = await PdfDoc.create();

  drawDocumentHeader(pdf, company, 'Purchase Order', po.po_number, [
    { label: 'PO date', value: formatDateForPdf(po.po_date) },
    { label: 'Expected delivery', value: formatDateForPdf(po.expected_delivery_date) },
  ]);

  const contentWidth = 595.28 - MARGIN * 2;
  pdf.text('Vendor', MARGIN, { size: 9, boldText: true });
  pdf.moveDown(13);
  pdf.text(po.vendor_name, MARGIN, { size: 11, boldText: true });
  pdf.moveDown(14);
  if (data.vendorAddress) pdf.paragraph(data.vendorAddress, MARGIN, contentWidth * 0.6, { size: 9 });
  if (data.vendorGstin) { pdf.text(`GSTIN: ${data.vendorGstin}`, MARGIN, { size: 9 }); pdf.moveDown(13); }
  if (po.project_name) { pdf.text(`Project: ${po.project_name}`, MARGIN, { size: 9 }); pdf.moveDown(13); }
  pdf.moveDown(8);

  const rows = items.map((it, idx) => [
    String(idx + 1),
    it.description,
    String(it.quantity),
    it.unit,
    formatMoneyForPdf(it.rate, false),
    `${it.tax_rate}%`,
    formatMoneyForPdf(it.tax_amount, false),
    formatMoneyForPdf(it.total, false),
  ]);
  pdf.table(COLUMNS, rows);
  pdf.moveDown(12);

  const totalsWidth = 220;
  const totalsX = MARGIN + contentWidth - totalsWidth;
  pdf.keyValueRow('Subtotal', formatMoneyForPdf(po.subtotal), totalsX, totalsWidth);
  pdf.keyValueRow('Tax', formatMoneyForPdf(po.tax_total), totalsX, totalsWidth);
  pdf.hr({ width: totalsWidth });
  pdf.moveDown(6);
  pdf.keyValueRow('Grand total', formatMoneyForPdf(po.grand_total), totalsX, totalsWidth, { boldLabel: true, boldValue: true, size: 12 });
  pdf.moveDown(20);

  if (po.notes) {
    pdf.ensureSpace(30);
    pdf.text('Notes', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    pdf.paragraph(po.notes, MARGIN, contentWidth, { size: 9 });
    pdf.moveDown(10);
  }

  drawSignatoryFooter(pdf, company);
  return pdf.save();
}
