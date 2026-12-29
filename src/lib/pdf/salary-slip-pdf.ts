import { PdfDoc, drawSignatoryFooter, formatMoneyForPdf, formatDateForPdf, MARGIN, PAGE_WIDTH, type PdfCompanyInfo } from './kit';
import type { PayrollEntry, PayrollPeriod, PayrollAdjustment } from '@/lib/types/database';

export interface SalarySlipPdfData {
  company: PdfCompanyInfo;
  period: PayrollPeriod;
  entry: PayrollEntry & { employee_name: string; employee_code: string };
  adjustments: PayrollAdjustment[];
}

export async function generateSalarySlipPdf(data: SalarySlipPdfData): Promise<Uint8Array> {
  const { company, period, entry, adjustments } = data;
  const pdf = await PdfDoc.create();
  const contentWidth = PAGE_WIDTH - MARGIN * 2;

  pdf.text(company.legal_name, MARGIN, { size: 15, boldText: true });
  pdf.text('SALARY SLIP', MARGIN, { size: 15, boldText: true, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(20);
  pdf.text(period.label, MARGIN, { size: 10, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(12);
  pdf.text(`${formatDateForPdf(period.start_date)} to ${formatDateForPdf(period.end_date)}`, MARGIN, { size: 9, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(16);
  pdf.hr();
  pdf.moveDown(18);

  pdf.keyValueRow('Employee name', entry.employee_name, MARGIN, contentWidth, { boldValue: true });
  pdf.keyValueRow('Employee code', entry.employee_code, MARGIN, contentWidth);
  pdf.keyValueRow('Wage method', entry.wage_method.replace('_', ' '), MARGIN, contentWidth);
  pdf.keyValueRow('Rate used', formatMoneyForPdf(entry.rate_used), MARGIN, contentWidth);
  pdf.keyValueRow('Approved units (days/hours)', String(entry.approved_units), MARGIN, contentWidth);
  pdf.moveDown(10);
  pdf.hr();
  pdf.moveDown(18);

  pdf.text('Earnings', MARGIN, { size: 10, boldText: true });
  pdf.moveDown(16);
  pdf.keyValueRow('Base pay', formatMoneyForPdf(entry.base_pay), MARGIN, contentWidth);
  if (entry.overtime_pay > 0) {
    pdf.keyValueRow(entry.overtime_units > 0 ? `Overtime (${entry.overtime_units} units @ ${formatMoneyForPdf(entry.overtime_rate)})` : 'Overtime', formatMoneyForPdf(entry.overtime_pay), MARGIN, contentWidth);
  }
  if (entry.bonuses > 0) pdf.keyValueRow('Bonuses', formatMoneyForPdf(entry.bonuses), MARGIN, contentWidth);
  if (entry.allowances > 0) pdf.keyValueRow('Allowances', formatMoneyForPdf(entry.allowances), MARGIN, contentWidth);
  if (entry.reimbursements > 0) pdf.keyValueRow('Reimbursements', formatMoneyForPdf(entry.reimbursements), MARGIN, contentWidth);
  pdf.hr();
  pdf.moveDown(6);
  pdf.keyValueRow('Gross earnings', formatMoneyForPdf(entry.gross_earnings), MARGIN, contentWidth, { boldLabel: true, boldValue: true });
  pdf.moveDown(14);

  pdf.text('Deductions', MARGIN, { size: 10, boldText: true });
  pdf.moveDown(16);
  if (entry.advances_recovered > 0) pdf.keyValueRow('Advance recovery', formatMoneyForPdf(entry.advances_recovered), MARGIN, contentWidth);
  if (entry.statutory_pf > 0) pdf.keyValueRow('Provident Fund (PF)', formatMoneyForPdf(entry.statutory_pf), MARGIN, contentWidth);
  if (entry.statutory_esi > 0) pdf.keyValueRow('ESI', formatMoneyForPdf(entry.statutory_esi), MARGIN, contentWidth);
  if (entry.statutory_pt > 0) pdf.keyValueRow('Professional Tax (PT)', formatMoneyForPdf(entry.statutory_pt), MARGIN, contentWidth);
  if (entry.statutory_tds > 0) pdf.keyValueRow('TDS', formatMoneyForPdf(entry.statutory_tds), MARGIN, contentWidth);
  if (entry.other_recoveries > 0) pdf.keyValueRow('Other recoveries', formatMoneyForPdf(entry.other_recoveries), MARGIN, contentWidth);
  // Adjustments are the itemized breakdown behind the aggregated earnings/
  // deduction fields above (bonuses/allowances/reimbursements/other
  // recoveries) — only the deduction-like ones are re-listed here, as
  // sub-lines under "Other recoveries", so nothing is double-counted.
  const deductionAdjustments = adjustments.filter((a) => ['deduction', 'penalty', 'manual'].includes(a.adjustment_type));
  for (const adj of deductionAdjustments) {
    pdf.keyValueRow(`  - ${adj.reason}`, formatMoneyForPdf(adj.amount), MARGIN, contentWidth, { size: 8.5 });
  }
  pdf.hr();
  pdf.moveDown(6);
  pdf.keyValueRow('Total deductions', formatMoneyForPdf(entry.deductions), MARGIN, contentWidth, { boldLabel: true, boldValue: true });
  pdf.moveDown(18);

  pdf.hr();
  pdf.moveDown(8);
  pdf.keyValueRow('NET PAY', formatMoneyForPdf(entry.net_pay), MARGIN, contentWidth, { boldLabel: true, boldValue: true, size: 13 });
  pdf.moveDown(10);
  pdf.keyValueRow('Payment status', entry.payment_status.toUpperCase(), MARGIN, contentWidth);
  if (entry.paid_amount > 0) pdf.keyValueRow('Amount paid so far', formatMoneyForPdf(entry.paid_amount), MARGIN, contentWidth);
  if (entry.payment_reference) pdf.keyValueRow('Payment reference', entry.payment_reference, MARGIN, contentWidth);
  pdf.moveDown(20);

  if (entry.notes) {
    pdf.ensureSpace(30);
    pdf.text('Notes', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    pdf.paragraph(entry.notes, MARGIN, contentWidth, { size: 9 });
    pdf.moveDown(10);
  }

  pdf.ensureSpace(30);
  pdf.text('This is a system-generated salary slip.', MARGIN, { size: 8 });

  drawSignatoryFooter(pdf, company);
  return pdf.save();
}
