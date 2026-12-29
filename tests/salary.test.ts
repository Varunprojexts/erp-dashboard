/** Salary sheets sent to the bot. Made-up workers only. Run with `npm run test:salary`. */
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { blockers, resolveSalary, salaryReply, salaryStep, startSalaryDraft, type MonthState, type SalaryDraft, type SalaryWorker } from '../src/lib/bot/salary';
import { SheetError } from '../src/lib/sheet/lines';
import { findDate, findMonth, readSalaryFile } from '../src/lib/sheet/salary';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; console.log(`ok  ${name}`); } catch (e) { process.exitCode = 1; console.log(`FAILED  ${name}\n`, e); } }

type V = string | number | null;
const HEAD: V[] = ['Sl.No', 'Emp Name', 'Skill Level', 'Actual Agreed amount', 'Wages inlcuding Bonus & Leave wages', 'Employee PF', 'PT', 'Total paid to employee', 'Employer PF', 'OT Payment Paid', 'Total Expenditure for the month', 'TATA RATE', 'TATA PAYMENT'];
const BODY: V[][] = [
  [1, 'Asha One', 'Skilled', 800, 20000, 2000, 200, 22200, 2100, 1000, 24300, 1000, 27000],
  [2, 'Bala Two', 'Unskilled', 600, 15000, 1500, 150, 16650, 1600, 0, 18250, 900, 24300],
  [3, 'Md.Chand Three', 'Skilled', 800, 0, 0, 0, 0, 0, 0, 0, 1000, 0],
];
const TOTAL: V[] = [null, null, null, null, 35000, 3500, 350, 38850, 3700, 1000, 42550, null, 51300];

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function sheetXml(rows: V[][]): string {
  return `<worksheet><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => {
    const ref = `r="${String.fromCharCode(65 + x)}${y + 1}"`;
    return v === null ? `<c ${ref} s="1"/>` : typeof v === 'number' ? `<c ${ref}><f>A1+1</f><v>${v}</v></c>` : `<c ${ref} t="inlineStr"><is><t>${xmlText(v)}</t></is></c>`;
  }).join('')}</row>`).join('')}</sheetData></worksheet>`;
}
function xlsx(sheets: Record<string, V[][]>): Uint8Array {
  const names = Object.keys(sheets);
  return zipSync({
    'xl/workbook.xml': strToU8(`<workbook><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
    ...Object.fromEntries(names.map((n, i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(sheetXml(sheets[n]!))])),
  });
}
async function pdf(rows: V[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([1400, 600]);
  rows.forEach((r, y) => r.forEach((v, x) => v !== null && String(v).split(' ').forEach((w, i) =>
    // Headings one word per line, as Excel wraps them; rows on one line.
    y === 0 ? page.drawText(w, { x: 20 + x * 105, y: 560 - i * 10, size: 8, font }) : i === 0 && page.drawText(String(v), { x: 20 + x * 105, y: 460 - y * 14, size: 8, font }))));
  return doc.save();
}
const workers: SalaryWorker[] = [{ id: 'w1', name: 'asha one', code: 'E-1', rate: 700, method: 'daily' }, { id: 'w2', name: 'Bala Two Kumar', code: 'E-2', rate: 600, method: 'daily' }];
const empty: MonthState = { locked: false, existing: [], paid: [], later: false };
const TODAY = '2026-12-29';
const draftOf = async (rows = [HEAD, ...BODY, TOTAL], caption = 'October 2026', list = workers): Promise<SalaryDraft> =>
  resolveSalary(startSalaryDraft(await readSalaryFile(xlsx({ Sheet1: rows }), 'a.xlsx', caption), 'a.xlsx', TODAY), list);
const next = (s: ReturnType<typeof salaryStep>): SalaryDraft => { assert.equal(s.action, 'draft'); return (s as { draft: SalaryDraft }).draft; };

await test('Excel and PDF give the same rows', async () => {
  const a = await readSalaryFile(xlsx({ 'Oct-26': [['Oct-26'], HEAD, ...BODY, TOTAL] }), 'a.xlsx', '');
  const b = await readSalaryFile(await pdf([HEAD, ...BODY, TOTAL]), 'October 2026 Salaries.pdf', '');
  assert.deepEqual(a, b);
  assert.equal(a.month, '2026-10');
  assert.equal(a.rows.length, 3);
  assert.deepEqual(a.problems, []);
  assert.deepEqual(a.rows[0], { no: 1, name: 'Asha One', skill: 'skilled', rate: 800, trade: null, phone: null, joined: null, days: 27, net: 20000, pf: 2000, pt: 200, esi: null, tds: null, gross: 22200, employer_pf: 2100, ot: 1000 });
  assert.equal(a.rows[1]!.skill, 'helper');
  assert.equal(a.rows[2]!.name, 'Md. Chand Three');
});
await test('lines and totals that do not add up are reported', async () => {
  const rows = BODY.map((r) => [...r]);
  rows[0]![7] = 22000; rows[1]![10] = 30000;
  const s = await readSalaryFile(xlsx({ s: [HEAD, ...rows, TOTAL] }), 'a.xlsx', '');
  assert.deepEqual(s.problems.map((p) => p.kind), ['sum', 'cost', 'total']);
});
await test('a list with only names, wages, phone and joining date', async () => {
  const s = await readSalaryFile(xlsx({ s: [['Name', 'Daily Wage', 'Mobile No', 'Date of Joining', 'Designation'], ['Asha One', 800, 9876543210, '05/08/2026', 'Mason']] }), 'list.xlsx', '');
  assert.equal(s.hasPay, false);
  assert.deepEqual([s.rows[0]!.phone, s.rows[0]!.joined, s.rows[0]!.trade], ['9876543210', '2026-08-05', 'Mason']);
});
await test('files that cannot be used are refused in words', async () => {
  for (const f of [strToU8('hello'), xlsx({ s: [['a', 1], ['b', 2]] }), strToU8('%PDF-1.7 broken'), strToU8('PK broken')]) {
    await assert.rejects(readSalaryFile(f, 'x', ''), SheetError);
  }
  const doc = await PDFDocument.create(); doc.addPage();
  await assert.rejects(async () => readSalaryFile(await doc.save(), 'scan.pdf', ''), /picture/);
});
await test('a workbook with several months uses the month in the message', async () => {
  const book = xlsx({ 'Sep 2026': [HEAD, BODY[1]!], 'Oct 2026': [HEAD, BODY[0]!] });
  await assert.rejects(readSalaryFile(book, 'all.xlsx', ''), /2 lists/);
  assert.equal((await readSalaryFile(book, 'all.xlsx', 'October 2026')).rows[0]!.name, 'Asha One');
});
await test('months and dates', () => {
  assert.deepEqual(['Oct-26', 'October 2026 Salaries.pdf', '2026-10-01', 'salary 10/2026', 'Sept 26'].map(findMonth), ['2026-10', '2026-10', '2026-10', '2026-10', '2026-09']);
  assert.deepEqual(['Total 2026', 'Mark 26x', '15/08/2026', 'Marks'].map(findMonth), [null, null, null, null]);
  assert.deepEqual(['15/08/2026', '1st Aug 2026', '31/02/2026'].map(findDate), ['2026-08-15', '2026-08-01', null]);
});
await test('same name is matched, a close name is asked, the rest are new', async () => {
  let d = await draftOf();
  assert.equal(d.rows[0]!.employee_id, 'w1');
  assert.equal(d.ask?.kind, 'worker');
  assert.match(salaryReply(d, workers, empty), /Bala Two Kumar/);
  assert.ok((salaryStep('no', d, workers, TODAY) as { note?: unknown }).note, 'a plain "no" is unclear here');
  d = next(salaryStep('1', d, workers, TODAY));
  assert.equal(d.rows[1]!.employee_id, 'w2');
  assert.equal(d.ask, null);
  const r = salaryReply(d, workers, empty);
  assert.match(r, /New workers \(1\)/);
  assert.match(r, /asha one|Asha One: ₹700 → ₹800/);
  assert.match(r, /Workers get: ₹36,000/);
  assert.match(r, /అవును/);
  assert.deepEqual(d.rows.map((x) => [x.set_rate, x.pay, x.base]), [[true, true, 22200], [false, true, 16650], [false, false, 0]]);
  assert.equal(salaryStep('అవును', d, workers, TODAY).action, 'confirm');
  assert.equal(salaryStep('వద్దు', d, workers, TODAY).action, 'cancel');
  assert.equal(salaryStep('Ravi food 200', d, workers, TODAY).action, 'say');
});
await test('an old sheet does not change wages', async () => {
  const d = next(salaryStep('all new', await draftOf(), workers, TODAY));
  salaryReply(d, workers, { ...empty, later: true });
  assert.ok(d.rows.every((r) => !r.set_rate));
  assert.equal(d.rows[1]!.is_new, true);
});
await test('work, joining date and month can be corrected before YES', async () => {
  let d = await draftOf(undefined, '', []);
  assert.equal(d.ask?.kind, 'month');
  assert.equal(salaryStep('yes', d, [], TODAY).action, 'draft');
  assert.equal(salaryStep('January 2027', d, [], TODAY).action, 'say');
  d = next(salaryStep('October 2026', d, [], TODAY));
  assert.deepEqual([d.month, d.joined], ['2026-10', '2026-10-01']);
  d = next(salaryStep('work: Electrician', d, [], TODAY));
  d = next(salaryStep('joining: 15/08/2026', d, [], TODAY));
  d = next(salaryStep('month is November 2026', d, [], TODAY));
  assert.deepEqual([d.trade, d.joined, d.month], ['Electrician', '2026-08-15', '2026-11']);
});
await test('the same name twice, or no wage, must be corrected in the file', async () => {
  const rows = [HEAD, BODY[0]!, [2, 'ASHA  ONE', ...BODY[1]!.slice(2)], [3, 'Devi Four', 'Skilled', null, 100, 0, 0, 100, 0, 0, 100, null, null]];
  const b = blockers(await draftOf(rows, 'October 2026', []));
  assert.match(b!.en, /ASHA ONE \(1, 2\)/);
  assert.match(b!.en, /Devi Four/);
  assert.equal(blockers(await draftOf(undefined, undefined, [])), undefined);
});
await test('a long file still fits in one Telegram message, in both languages', async () => {
  const rows = Array.from({ length: 200 }, (_, i): V[] => [i + 1, `Worker Longname ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}q`, ...BODY[0]!.slice(2)]);
  const reply = salaryReply(await draftOf([HEAD, ...rows], 'October 2026', []), [], empty);
  assert.ok(reply.length <= 4000);
  assert.match(reply, /and \d+ more/);
  assert.match(reply, /వద్దు" అని పంపండి\.$/);
});
console.log(`${passed} passed`);
