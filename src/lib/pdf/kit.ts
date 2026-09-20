/**
 * Shared low-level PDF drawing helpers built on pdf-lib (pure JS, no native
 * deps or headless browser — works in edge/serverless runtimes, per
 * ARCHITECTURE.md's stated choice). Every document generator
 * (quotation/invoice/purchase-order/salary-slip/report) builds on this one
 * "document builder" instead of hand-rolling pdf-lib calls, so headers,
 * tables, and page-break handling look and behave the same everywhere.
 *
 * IMPORTANT: pdf-lib's StandardFonts (Helvetica) use WinAnsi encoding,
 * which does NOT include the Rupee sign (₹, U+20B9) — drawing it throws at
 * runtime. Money in PDFs is therefore formatted with formatMoneyForPdf()
 * below ("Rs. 12,50,000.00"), never with the UI's formatINR() which
 * prepends the ₹ glyph. This is a deliberate, permanent divergence from the
 * on-screen formatting, not an oversight.
 */
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb, type RGB } from 'pdf-lib';
import { roundCurrency } from '@/lib/calculations/currency';

export const PAGE_WIDTH = 595.28; // A4 in points
export const PAGE_HEIGHT = 841.89;
export const MARGIN = 40;

export function formatMoneyForPdf(amount: number, withPrefix = true): string {
  const formatted = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    roundCurrency(amount)
  );
  return withPrefix ? `Rs. ${formatted}` : formatted;
}

export function formatDateForPdf(date: string | null | undefined): string {
  if (!date) return '—';
  return new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const INK: RGB = rgb(0.1, 0.1, 0.12);
const MUTED: RGB = rgb(0.45, 0.45, 0.48);
const RULE: RGB = rgb(0.82, 0.82, 0.84);
const HEADER_FILL: RGB = rgb(0.94, 0.94, 0.96);

export interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

/**
 * A vertical cursor over one or more A4 pages. Every draw call advances
 * `y`; when a call would run past the bottom margin, a new page is started
 * automatically (tables re-print their header row on the new page too).
 */
export class PdfDoc {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;

  private constructor(doc: PDFDocument, font: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.font = font;
    this.bold = bold;
    this.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.y = PAGE_HEIGHT - MARGIN;
  }

  static async create(): Promise<PdfDoc> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    return new PdfDoc(doc, font, bold);
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.y = PAGE_HEIGHT - MARGIN;
  }

  /** Starts a new page if `height` would run past the bottom margin. Returns true when it did, so callers (e.g. table rows) know to redraw anything page-scoped like a header row. */
  ensureSpace(height: number): boolean {
    if (this.y - height < MARGIN) {
      this.newPage();
      return true;
    }
    return false;
  }

  moveDown(amount: number) {
    this.y -= amount;
  }

  /** A single line of text at a given x. Does not wrap — callers pick sizes/widths that fit. */
  text(
    str: string,
    x: number,
    opts: { size?: number; boldText?: boolean; color?: RGB; align?: 'left' | 'right' | 'center'; maxWidth?: number } = {}
  ) {
    const { size = 10, boldText = false, color = INK, align = 'left', maxWidth } = opts;
    const font = boldText ? this.bold : this.font;
    const safe = sanitizeForPdf(str);
    let drawX = x;
    if (align !== 'left' && maxWidth) {
      const w = font.widthOfTextAtSize(safe, size);
      drawX = align === 'right' ? x + maxWidth - w : x + (maxWidth - w) / 2;
    }
    this.page.drawText(safe, { x: drawX, y: this.y, size, font, color });
  }

  /** Wraps long text into multiple lines within maxWidth, returning the total height consumed. */
  paragraph(str: string, x: number, maxWidth: number, opts: { size?: number; boldText?: boolean; color?: RGB; lineHeight?: number } = {}): number {
    const { size = 10, boldText = false, color = INK, lineHeight = size + 3 } = opts;
    const font = boldText ? this.bold : this.font;
    const words = sanitizeForPdf(str).split(/\s+/).filter(Boolean);
    let line = '';
    let lines: string[] = [];
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    this.ensureSpace(lines.length * lineHeight);
    for (const l of lines) {
      this.page.drawText(l, { x, y: this.y, size, font, color });
      this.y -= lineHeight;
    }
    return lines.length * lineHeight;
  }

  hr(opts: { color?: RGB; width?: number } = {}) {
    this.ensureSpace(1);
    const { color = RULE, width = PAGE_WIDTH - MARGIN * 2 } = opts;
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: MARGIN + width, y: this.y }, thickness: 0.75, color });
  }

  /** label left, value right-aligned within the same row — used for "Bill To" / totals blocks. */
  keyValueRow(label: string, value: string, x: number, width: number, opts: { size?: number; boldValue?: boolean; boldLabel?: boolean; color?: RGB } = {}) {
    const { size = 10, boldValue = false, boldLabel = false, color = INK } = opts;
    this.ensureSpace(size + 6);
    this.text(label, x, { size, color: MUTED, boldText: boldLabel });
    this.text(value, x, { size, color, align: 'right', maxWidth: width, boldText: boldValue });
    this.y -= size + 6;
  }

  /**
   * A bordered table with a shaded header row. Rows are `string[]` matching
   * `columns`. Automatically re-draws the header on a fresh page when the
   * table spans more than one.
   */
  table(columns: TableColumn[], rows: string[][], opts: { rowHeight?: number; headerHeight?: number; fontSize?: number } = {}) {
    const { rowHeight = 20, headerHeight = 22, fontSize = 9 } = opts;
    const tableWidth = columns.reduce((s, c) => s + c.width, 0);
    const startX = MARGIN;

    const drawHeader = () => {
      this.ensureSpace(headerHeight);
      this.page.drawRectangle({ x: startX, y: this.y - headerHeight + 4, width: tableWidth, height: headerHeight, color: HEADER_FILL });
      let cx = startX;
      for (const col of columns) {
        this.text(col.header, cx + 4, { size: fontSize, boldText: true, align: col.align, maxWidth: col.width - 8 });
        cx += col.width;
      }
      this.y -= headerHeight;
    };

    drawHeader();
    for (const row of rows) {
      const brokeToNewPage = this.ensureSpace(rowHeight);
      if (brokeToNewPage) drawHeader();
      let cx = startX;
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        if (!col) continue;
        this.text(row[i] ?? '', cx + 4, { size: fontSize, align: col.align, maxWidth: col.width - 8 });
        cx += col.width;
      }
      this.page.drawLine({ start: { x: startX, y: this.y - 4 }, end: { x: startX + tableWidth, y: this.y - 4 }, thickness: 0.5, color: RULE });
      this.y -= rowHeight;
    }
  }

  async save(): Promise<Uint8Array> {
    return this.doc.save();
  }
}

export interface PdfCompanyInfo {
  legal_name: string;
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  bank_name?: string | null;
  bank_account_name?: string | null;
  bank_account_no?: string | null;
  bank_ifsc?: string | null;
  bank_branch?: string | null;
  upi_id?: string | null;
  authorised_signatory_name?: string | null;
  authorised_signatory_designation?: string | null;
}

/** Company letterhead block + document title/number/date on the right — the same layout for every document type. */
export function drawDocumentHeader(
  pdf: PdfDoc,
  company: PdfCompanyInfo,
  docTitle: string,
  docNumber: string,
  fields: { label: string; value: string }[]
) {
  const contentWidth = PAGE_WIDTH - MARGIN * 2;
  pdf.text(company.legal_name, MARGIN, { size: 15, boldText: true });
  pdf.text(docTitle.toUpperCase(), MARGIN, { size: 15, boldText: true, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(18);

  const addressLine = [company.address_line1, company.address_line2, company.city, company.state, company.pincode].filter(Boolean).join(', ');
  if (addressLine) {
    pdf.text(addressLine, MARGIN, { size: 9, color: MUTED });
    pdf.moveDown(13);
  }
  const contactLine = [company.gstin ? `GSTIN: ${company.gstin}` : null, company.phone, company.email].filter(Boolean).join('  |  ');
  if (contactLine) {
    pdf.text(contactLine, MARGIN, { size: 9, color: MUTED });
    pdf.moveDown(13);
  }

  pdf.text(`${docNumber}`, MARGIN, { size: 11, boldText: true, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(15);
  for (const f of fields) {
    pdf.text(`${f.label}: ${f.value}`, MARGIN, { size: 9, color: MUTED, align: 'right', maxWidth: contentWidth });
    pdf.moveDown(12);
  }
  pdf.moveDown(6);
  pdf.hr();
  pdf.moveDown(16);
}

/** "For {company}" + signatory line + bank details, printed at the current cursor (call near the end of a document). */
export function drawSignatoryFooter(pdf: PdfDoc, company: PdfCompanyInfo, opts: { showBankDetails?: boolean } = {}) {
  pdf.ensureSpace(90);
  if (opts.showBankDetails && (company.bank_name || company.upi_id)) {
    pdf.text('Bank details', MARGIN, { size: 9, boldText: true });
    pdf.moveDown(13);
    if (company.bank_account_name) { pdf.text(`Account name: ${company.bank_account_name}`, MARGIN, { size: 9, color: MUTED }); pdf.moveDown(12); }
    if (company.bank_name) { pdf.text(`Bank: ${company.bank_name}${company.bank_branch ? `, ${company.bank_branch}` : ''}`, MARGIN, { size: 9, color: MUTED }); pdf.moveDown(12); }
    if (company.bank_account_no) { pdf.text(`Account no.: ${company.bank_account_no}`, MARGIN, { size: 9, color: MUTED }); pdf.moveDown(12); }
    if (company.bank_ifsc) { pdf.text(`IFSC: ${company.bank_ifsc}`, MARGIN, { size: 9, color: MUTED }); pdf.moveDown(12); }
    if (company.upi_id) { pdf.text(`UPI: ${company.upi_id}`, MARGIN, { size: 9, color: MUTED }); pdf.moveDown(12); }
  }
  const contentWidth = PAGE_WIDTH - MARGIN * 2;
  pdf.text(`For ${company.legal_name}`, MARGIN, { size: 10, align: 'right', maxWidth: contentWidth });
  pdf.moveDown(40);
  pdf.text(company.authorised_signatory_name || 'Authorised Signatory', MARGIN, { size: 10, boldText: true, align: 'right', maxWidth: contentWidth });
  if (company.authorised_signatory_designation) {
    pdf.moveDown(12);
    pdf.text(company.authorised_signatory_designation, MARGIN, { size: 9, color: MUTED, align: 'right', maxWidth: contentWidth });
  }
}

/** pdf-lib's StandardFonts only support WinAnsi (Latin-1-ish) — strip anything outside that range (₹, curly quotes from pasted text, etc.) rather than letting drawText throw. */
export function sanitizeForPdf(str: string): string {
  return String(str ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/–|—/g, '-')
    .replace(/[^\x00-\xFF]/g, '?');
}
