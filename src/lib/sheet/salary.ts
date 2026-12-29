import { hasLetters, SheetError, toNumber, type Line, type RawTable } from './lines';
import { readPdf } from './pdf';
import { readXlsx } from './xlsx';

/** One worker's line. Money is null when the sheet has no such column or the cell is empty. */
export interface SalaryRow {
  no: number;
  name: string;
  skill: 'skilled' | 'semi_skilled' | 'highly_skilled' | 'helper' | 'supervisor' | null;
  rate: number | null;
  trade: string | null;
  phone: string | null;
  joined: string | null;
  days: number | null;
  net: number | null;
  pf: number | null;
  pt: number | null;
  esi: number | null;
  tds: number | null;
  gross: number | null;
  employer_pf: number | null;
  ot: number | null;
}
export type Problem =
  | { kind: 'sum'; no: number; name: string; shown: number; expected: number }
  | { kind: 'cost'; no: number; name: string; shown: number; expected: number }
  | { kind: 'total'; column: string; shown: number; expected: number };
export interface SalarySheet {
  month: string | null; // YYYY-MM
  rows: SalaryRow[];
  hasPay: boolean;
  /** There are columns with what the client pays. */
  hasClient: boolean;
  problems: Problem[];
}

type Field = 'no' | 'name' | 'skill' | 'rate' | 'trade' | 'phone' | 'joined' | 'days' | 'net' | 'pf' | 'pt' | 'esi' | 'tds' | 'gross' | 'employer_pf' | 'ot' | 'cost' | 'client';
/** On the heading without spaces, because a PDF breaks words over lines. First match wins. */
const FIELDS: [Field, RegExp][] = [
  ['client', /tata|client|customer|invoice|billing|receive|balance/],
  ['no', /^(sl|sr|s|serial)?(no|num|number)$/],
  ['employer_pf', /employer.*pf|pf.*employer|companypf|employer.*provident/],
  ['pf', /pf|provident/],
  ['pt', /^pt$|prof.*tax/],
  ['esi', /^(employee)?esic?$/],
  ['tds', /^tds$/],
  ['name', /^(emp|employees?|workers?|labours?|staff|full|the)?names?(of(the)?(emp|employees?|workers?|labours?|staff))?$|^(employee|worker)s?$/],
  ['skill', /skill/],
  ['phone', /phone|mobile|contact/],
  ['joined', /joining|^doj$/],
  ['ot', /^(ot|overtime)(?!.*(hour|hrs|rate|calc|agreed)).*(pay|amount|amt|paid|wages|total)|^(ot|overtime)$/],
  ['rate', /agreedamount|agreedrate|agreedwage|dailywage|dailyrate|perday|dayrate|wagerate|rateofwage|^(rate|wage)$/],
  ['trade', /trade|designation|typeofwork|occupation|^(job|work|category|position)$/],
  ['days', /^(total|no|noof|number|numberof)?(days|duties|presentdays|workingdays|daysworked|dayspresent|attendance)(worked|present)?$/],
  ['cost', /expenditure|totalcost|ctc/],
  ['gross', /totalpaid|gross|totalearning/],
  ['net', /^wages|^net|takehome|inhand/],
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Oct-26", "October 2026 Salaries.pdf", "2026-10-01", "10/2026" -> "2026-10" */
export function findMonth(text: string): string | null {
  const s = text.toLowerCase();
  const iso = s.match(/(?<!\d)(20\d\d)-(0[1-9]|1[0-2])(?!\d)/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const word = s.match(/(?<![a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?[\s\-_,.'’]*(20\d\d|\d\d)(?!\d)/);
  if (word) return `${word[2]!.length === 2 ? `20${word[2]}` : word[2]}-${String(MONTHS.indexOf(word[1]!) + 1).padStart(2, '0')}`;
  const digits = s.match(/(?<![\d/])(0?[1-9]|1[0-2])[/-](20\d\d)(?!\d)/);
  return digits ? `${digits[2]}-${digits[1]!.padStart(2, '0')}` : null;
}

export function findDate(text: string): string | null {
  const iso = text.match(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/);
  const dmy = text.match(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)(?!\d)/);
  const word = text.toLowerCase().match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+(20\d\d)/);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : word ? [word[3], String(MONTHS.indexOf(word[2]!) + 1), word[1]] : [];
  if (!y) return null;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d) ? date.toISOString().slice(0, 10) : null;
}

const TOTAL = /^(grand |sub ?)?total\b/i;
const cellAt = (line: Line, col: number) => line.find((c) => c.from <= col && c.to >= col)?.text ?? '';

function skillOf(text: string): SalaryRow['skill'] {
  const s = text.toLowerCase().replace(/[^a-z]/g, '');
  if (/^(unskilled|helper)/.test(s)) return 'helper';
  if (/^semi/.test(s)) return 'semi_skilled';
  if (/^high/.test(s)) return 'highly_skilled';
  if (/^super/.test(s)) return 'supervisor';
  return /^skilled/.test(s) ? 'skilled' : null;
}

const compact = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const nameHeading = FIELDS.find((f) => f[0] === 'name')![1];

/** null: this sheet has no list of workers with their wage. */
function readTable(table: RawTable): SalarySheet | null {
  const places = table.lines.flatMap((line, i) => line.filter((c) => nameHeading.test(compact(c.text))).map((c) => ({ col: c.from, line: i })));
  // A heading can be split over lines ("Employee" / "PF"), so first look for a column whose whole heading is a name.
  for (const whole of [true, false]) {
    for (const p of places) { const found = readFrom(table, p.col, p.line, whole); if (found) return found; }
  }
  return null;
}

function readFrom(table: RawTable, nameCol: number, headLine: number, whole: boolean): SalarySheet | null {
  const { lines } = table;
  const width = Math.max(0, ...lines.flat().map((c) => c.to + 1));
  const isRow = (l: Line) => { const n = cellAt(l, nameCol); return hasLetters(n) && !TOTAL.test(n) && !nameHeading.test(compact(n)) && l.some((c) => c.from !== nameCol && toNumber(c.text) !== null); };
  const start = lines.findIndex((l, i) => i > headLine && isRow(l));
  if (start < 0) return null;

  const heading = Array.from({ length: width }, () => '');
  const above = lines.slice(Math.max(0, headLine - 8), start);
  for (const c of above.flat()) {
    if (findMonth(c.text) || c.to - c.from + 1 > Math.max(3, width / 2)) continue; // a title over the table
    for (let i = c.from; i <= c.to && i < width; i++) heading[i] += ` ${c.text}`;
  }
  if (whole && !nameHeading.test(compact(heading[nameCol]!))) return null;
  const fields = new Map<Field, number>();
  const client: number[] = [];
  for (let i = 0; i < width; i++) {
    const field = FIELDS.find((f) => f[1].test(compact(heading[i]!)))?.[0];
    if (field === 'client') client.push(i);
    else if (field && !fields.has(field)) fields.set(field, i);
  }
  fields.set('name', nameCol);
  if (!fields.has('rate')) return null;

  const rows: SalaryRow[] = [];
  const problems: Problem[] = [];
  const totals: Line[] = [];
  for (const line of lines.slice(start)) {
    if (!isRow(line)) { if (line.some((c) => toNumber(c.text) !== null)) totals.push(line); continue; }
    const text = (f: Field) => (fields.has(f) ? cellAt(line, fields.get(f)!) : '');
    const num = (f: Field) => { const n = toNumber(text(f)); return n !== null && n >= 0 ? n : null; };
    const phone = text('phone').replace(/\D/g, '').slice(-10);
    // Two client columns side by side are "rate, amount": the days worked follow from them.
    const [billRate, billed] = client.length === 2 ? client.map((c) => toNumber(cellAt(line, c)) ?? 0) : [0, 0];
    const billedDays = billRate ? billed! / billRate : 0;
    const days = num('days') ?? (billedDays > 0 && billedDays <= 31 && Number.isInteger(billedDays * 2) ? billedDays : null);
    rows.push({
      no: num('no') ?? rows.length + 1,
      name: text('name').replace(/\.(?=\S)/g, '. ').replace(/\s+/g, ' ').trim().slice(0, 80),
      skill: skillOf(text('skill')),
      rate: num('rate') || null,
      trade: hasLetters(text('trade')) ? text('trade').slice(0, 60) : null,
      phone: /^[6-9]\d{9}$/.test(phone) ? phone : null,
      joined: findDate(text('joined')),
      days: days !== null && days <= 31 ? days : null,
      net: num('net'), pf: num('pf'), pt: num('pt'), esi: num('esi'), tds: num('tds'),
      gross: num('gross'), employer_pf: num('employer_pf'), ot: num('ot'),
    });
    const r = rows[rows.length - 1]!;
    const expected = (r.net ?? 0) + (r.pf ?? 0) + (r.pt ?? 0) + (r.esi ?? 0) + (r.tds ?? 0);
    if (r.net !== null && r.gross !== null && Math.abs(expected - r.gross) > 1) { problems.push({ kind: 'sum', no: r.no, name: r.name, shown: r.gross, expected }); continue; }
    const cost = num('cost'), paid = (r.gross ?? expected) + (r.employer_pf ?? 0);
    if (cost !== null && Math.abs(cost - paid) > 1 && Math.abs(cost - paid - (r.ot ?? 0)) > 1) problems.push({ kind: 'cost', no: r.no, name: r.name, shown: cost, expected: paid });
  }
  // The sheet's own totals prove that every line was read.
  for (const f of ['net', 'pf', 'pt', 'gross', 'employer_pf', 'ot'] as const) {
    const col = fields.get(f);
    const shown = col === undefined ? null : totals.map((l) => toNumber(cellAt(l, col))).find((n) => n !== null && n > 0) ?? null;
    const expected = rows.reduce((sum, r) => sum + (r[f] ?? 0), 0);
    if (shown !== null && Math.abs(shown - expected) > 2) problems.push({ kind: 'total', column: heading[col!]!.trim(), shown, expected });
  }
  return {
    month: above.flat().map((c) => findMonth(c.text)).find(Boolean) ?? findMonth(table.name),
    rows,
    hasPay: (fields.has('gross') || fields.has('net')) && rows.some((r) => (r.gross ?? r.net ?? 0) > 0),
    hasClient: client.length > 0,
    problems,
  };
}

const needed = () => new SheetError(
  'I cannot find a list of workers in this file. The table needs a heading row with at least "Emp Name" and "Agreed amount" (or "Daily wage").',
  'ఈ ఫైల్‌లో వర్కర్ల లిస్ట్ కనిపించలేదు. టేబుల్ పైన కనీసం "Emp Name", "Agreed amount" (లేదా "Daily wage") అనే హెడింగ్స్ ఉండాలి.'
);

export async function readSalaryFile(bytes: Uint8Array, fileName: string, caption: string): Promise<SalarySheet> {
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  let tables: RawTable[];
  if (starts(0x25, 0x50, 0x44, 0x46)) tables = await readPdf(bytes);
  else if (starts(0x50, 0x4b)) tables = readXlsx(bytes);
  else if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new SheetError('This is an old Excel file, or it has a password. In Excel, choose Save As, pick "Excel Workbook (.xlsx)" and send that.', 'ఇది పాత Excel ఫైల్, లేదా దానికి పాస్‌వర్డ్ ఉంది. Excel లో Save As నొక్కి "Excel Workbook (.xlsx)" ఎంచుకుని ఆ ఫైల్ పంపండి.');
  else throw new SheetError('I can only read Excel (.xlsx) and PDF files.', 'నేను Excel (.xlsx), PDF ఫైల్స్ మాత్రమే చదవగలను.');

  const wanted = findMonth(caption);
  let found = tables.flatMap((t) => { const s = readTable(t); return s ? [{ ...s, tab: t.name }] : []; });
  if (!found.length) throw needed();
  if (found.length > 1) {
    const month = wanted ?? findMonth(fileName);
    const match = month ? found.filter((s) => s.month === month) : [];
    if (match.length !== 1) {
      const names = found.map((s) => s.tab).join(', ');
      throw new SheetError(`This file has ${found.length} lists of workers: ${names}. Send it again and write the month with it, for example: October 2026`, `ఈ ఫైల్‌లో ${found.length} వర్కర్ల లిస్ట్‌లు ఉన్నాయి: ${names}. ఏ నెలదో రాసి ఫైల్‌ని మళ్ళీ పంపండి. ఉదాహరణకు: October 2026`);
    }
    found = match;
  }
  const { tab: _tab, ...sheet } = found[0]!;
  if (sheet.rows.length > 500) throw new SheetError('This file has more than 500 workers. Please split it.', 'ఈ ఫైల్‌లో 500 కంటే ఎక్కువ మంది ఉన్నారు. దాన్ని విడగొట్టి పంపండి.');
  return { ...sheet, month: wanted ?? sheet.month ?? findMonth(fileName) };
}
