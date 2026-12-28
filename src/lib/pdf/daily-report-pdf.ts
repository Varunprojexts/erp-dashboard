import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import type { DailyEntryRow } from '@/lib/types/database';
import { sumDays } from '@/lib/daily/queries';
import { formatDay } from '@/lib/daily/dates';
import { formatMoneyForPdf, sanitizeForPdf, type PdfCompanyInfo } from './kit';

// A4 landscape: this report has more columns than the portrait documents in kit.ts.
const W = 841.89;
const H = 595.28;
const M = 28;
const SIZE = 7.5;
const LINE = 9.5;
const PAD = 4;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.78, 0.78, 0.82);
const HEAD = rgb(0.92, 0.93, 0.97);

const money = (n: number) => (Number(n) ? formatMoneyForPdf(Number(n), false).replace(/\.00$/, '') : '-');

interface Column { header: string; width: number; right?: boolean; value: (r: DailyEntryRow, i: number) => string }

const DAY_COLUMNS: Column[] = [
  { header: 'No.', width: 24, value: (_r, i) => String(i + 1) },
  { header: 'Name', width: 88, value: (r) => `${r.full_name}\n${r.employee_code}` },
  { header: 'Phone', width: 62, value: (r) => r.phone ?? '-' },
  { header: 'Address', width: 108, value: (r) => r.address ?? '-' },
  { header: 'Site', width: 88, value: (r) => (r.site ?? '-') + (r.days_planned ? `\n${r.days_planned} day${r.days_planned > 1 ? 's' : ''}` : '') },
  { header: 'Job', width: 66, value: (r) => r.work ?? r.trade },
  { header: 'From / stay / notes', width: 113.89, value: (r) => [r.coming_from && `From: ${r.coming_from}`, r.stay_details && `Stay: ${r.stay_details}`, r.notes].filter(Boolean).join('\n') || '-' },
  { header: 'Transport', width: 42, right: true, value: (r) => money(r.transport) },
  { header: 'Food', width: 36, right: true, value: (r) => money(r.food) },
  { header: 'Stay', width: 36, right: true, value: (r) => money(r.stay) },
  { header: 'Other', width: 36, right: true, value: (r) => money(r.other) },
  { header: 'Total', width: 42, right: true, value: (r) => money(r.total_expense) },
  { header: 'Advance', width: 44, right: true, value: (r) => money(r.advance) },
];

// Several days need to say which day each row is. The room comes from the two widest columns.
const RANGE_COLUMNS: Column[] = DAY_COLUMNS.flatMap((c) =>
  c.header === 'No.' ? [c, { header: 'Date', width: 48, value: (r: DailyEntryRow) => formatDay(r.entry_date) }]
    : c.header === 'Address' || c.header === 'From / stay / notes' ? [{ ...c, width: c.width - 24 }] : [c]
);

/** Wraps on spaces, and breaks a single word that is wider than the column. */
function wrap(text: string, font: PDFFont, width: number): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = '';
    for (let word of sanitizeForPdf(raw).split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, SIZE) <= width) { line = candidate; continue; }
      if (line) out.push(line);
      while (font.widthOfTextAtSize(word, SIZE) > width) {
        let n = word.length - 1;
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), SIZE) > width) n -= 1;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

export async function generateDailyReportPdf(data: { company: PdfCompanyInfo; date: string; from?: string; rows: DailyEntryRow[] }): Promise<Uint8Array> {
  const COLUMNS = data.from ? RANGE_COLUMNS : DAY_COLUMNS;
  const doc = await PDFDocument.create();
  doc.setTitle(`Daily report ${data.date}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([W, H]);
  let y = H - M - 12;

  const cells = (values: string[][], f: PDFFont, height: number, fill?: typeof HEAD) => {
    const tableWidth = COLUMNS.reduce((s, c) => s + c.width, 0);
    if (fill) page.drawRectangle({ x: M, y: y - height, width: tableWidth, height, color: fill });
    let x = M;
    COLUMNS.forEach((col, i) => {
      (values[i] ?? []).forEach((line, n) => {
        const dx = col.right ? col.width - PAD - f.widthOfTextAtSize(line, SIZE) : PAD;
        page.drawText(line, { x: x + dx, y: y - PAD - SIZE - n * LINE, size: SIZE, font: f, color: INK });
      });
      page.drawLine({ start: { x, y }, end: { x, y: y - height }, thickness: 0.4, color: RULE });
      x += col.width;
    });
    page.drawLine({ start: { x, y }, end: { x, y: y - height }, thickness: 0.4, color: RULE });
    page.drawLine({ start: { x: M, y: y - height }, end: { x, y: y - height }, thickness: 0.4, color: RULE });
    y -= height;
  };
  const header = () => cells(COLUMNS.map((c) => [c.header]), bold, LINE + PAD * 2, HEAD);

  page.drawText(sanitizeForPdf(data.company.legal_name), { x: M, y, size: 14, font: bold, color: INK });
  const title = data.from ? `Report - ${formatDay(data.from)} to ${formatDay(data.date)}` : `Daily report - ${formatDay(data.date)}`;
  page.drawText(title, { x: W - M - bold.widthOfTextAtSize(title, 14), y, size: 14, font: bold, color: INK });
  const t = sumDays(data.rows);
  y -= 16;
  page.drawText(
    `${t.workers} worker${t.workers === 1 ? '' : 's'}${data.from ? `   |   ${data.rows.length} entries` : ''}   |   Spent: ${formatMoneyForPdf(t.expense)}   |   Advances: ${formatMoneyForPdf(t.advance)}   |   Amounts in rupees`,
    { x: M, y, size: 9, font, color: MUTED }
  );
  y -= 12;

  header();
  if (data.rows.length === 0) {
    page.drawText(data.from ? 'No entries in these days.' : 'No entries for this day.', { x: M + PAD, y: y - 16, size: 9, font, color: MUTED });
  }
  data.rows.forEach((row, i) => {
    const values = COLUMNS.map((c) => wrap(c.value(row, i), font, c.width - PAD * 2));
    const height = Math.max(...values.map((v) => v.length)) * LINE + PAD * 2;
    if (y - height < M + 14) { page = doc.addPage([W, H]); y = H - M; header(); }
    cells(values, font, height);
  });
  if (data.rows.length > 0) {
    if (y - LINE - PAD * 2 < M + 14) { page = doc.addPage([W, H]); y = H - M; header(); }
    const totals = COLUMNS.map(() => ['']);
    totals[COLUMNS.findIndex((c) => c.header === 'Name')] = ['TOTAL'];
    const amounts = COLUMNS.findIndex((c) => c.header === 'Transport');
    [t.transport, t.food, t.stay, t.other, t.expense, t.advance].forEach((v, i) => { totals[amounts + i] = [money(v)]; });
    cells(totals, bold, LINE + PAD * 2, HEAD);
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 50, y: 14, size: 7, font, color: MUTED }));
  return doc.save();
}
