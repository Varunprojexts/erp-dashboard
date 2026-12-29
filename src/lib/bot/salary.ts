import { formatINR } from '@/lib/calculations/currency';
import { findDate, findMonth, type SalaryRow, type SalarySheet } from '@/lib/sheet/salary';
import { both, dayIn, joinBi, monthIn, type Bi, type Lang } from './bilingual';
import { isNo, isYes } from './conversation';
import { matchWorker, normalize, type Named } from './match';
import { isNewWord, plainDigits, saysEveryone } from './telugu';

/**
 * A salary sheet sent to the bot. Like conversation.ts there is no database
 * here (tests/salary.test.ts). fn_confirm_salary_draft (0023) saves the draft.
 */
export interface SalaryWorker extends Named { code: string; rate: number; method: string }
export interface SalaryDraftRow extends SalaryRow { employee_id?: string; is_new?: boolean; set_rate?: boolean; pay?: boolean; base?: number }
export interface SalaryDraft {
  kind: 'salary';
  file: string;
  month: string | null;
  method: 'daily' | 'monthly';
  trade: string;
  joined: string;
  rows: SalaryDraftRow[];
  problems: SalarySheet['problems'];
  unsaved: Bi | null;
  ask: { kind: 'worker'; index: number; options: { id: string; label: string }[] } | { kind: 'month' } | null;
}
/** What the dashboard already has for the draft's month. */
export interface MonthState { locked: boolean; existing: string[]; paid: string[]; later: boolean }
export type SalaryStep =
  | { action: 'draft'; draft: SalaryDraft; note?: Bi }
  | { action: 'confirm' }
  | { action: 'cancel' }
  | { action: 'say'; text: Bi };

const rs = (n: number) => formatINR(n, { decimals: Number.isInteger(n) ? 0 : 2 });
const deductions = (r: SalaryRow) => (r.pf ?? 0) + (r.pt ?? 0) + (r.esi ?? 0) + (r.tds ?? 0);
const baseOf = (r: SalaryRow) => Math.round((r.net !== null ? r.net + deductions(r) : r.gross ?? 0) * 100) / 100;

export function startSalaryDraft(sheet: SalarySheet, file: string, today: string): SalaryDraft {
  const rates = sheet.rows.flatMap((r) => r.rate ?? []).sort((a, b) => a - b);
  const month = sheet.hasPay ? sheet.month : null;
  const first = month ? `${month}-01` : today;
  return {
    kind: 'salary', file, month,
    // Nobody earns this much a day, so the sheet has monthly salaries.
    method: (rates[Math.floor(rates.length / 2)] ?? 0) > 5000 ? 'monthly' : 'daily',
    trade: 'Worker',
    joined: first < today ? first : today,
    rows: sheet.rows.map((r) => { const base = baseOf(r); return { ...r, base, pay: sheet.hasPay && base + (r.ot ?? 0) > 0 }; }),
    problems: sheet.problems,
    unsaved: joinBi([
      sheet.rows.some((r) => r.employer_pf) && { en: 'employer PF', te: 'కంపెనీ కట్టే PF' },
      sheet.hasClient && { en: 'client payment (Tata)', te: 'క్లయింట్ ఇచ్చే డబ్బు (Tata)' },
    ], ', ') ?? null,
    ask: null,
  };
}

/** Things to put right in the sheet itself. */
export function blockers(draft: SalaryDraft): Bi | undefined {
  const seen = new Map<string, SalaryDraftRow>();
  const twice: string[] = [];
  for (const r of draft.rows) {
    const key = normalize(r.name), other = seen.get(key);
    if (other) twice.push(`${r.name} (${other.no}, ${r.no})`);
    seen.set(key, r);
  }
  const noWage = draft.rows.filter((r) => !r.rate && !r.employee_id).map((r) => `${r.name} (${r.no})`);
  return joinBi([
    twice.length > 0 && {
      en: `The same name is there twice: ${twice.join('; ')}. Add something to tell them apart, like the village.`,
      te: `ఒకే పేరు రెండుసార్లు ఉంది: ${twice.join('; ')}. ఊరి పేరు లాంటిది చేర్చి వేరు చేయండి.`,
    },
    noWage.length > 0 && {
      en: `There is no agreed amount for: ${noWage.join('; ')}.`,
      te: `వీరి కూలి మొత్తం లేదు: ${noWage.join('; ')}.`,
    },
  ]);
}

/** Only the same full name counts as the same person. Anything close is asked, because this is about pay. */
export function resolveSalary(draft: SalaryDraft, workers: SalaryWorker[]): SalaryDraft {
  draft.ask = null;
  const names = workers.map((w) => normalize(w.name));
  const used = new Set(draft.rows.flatMap((r) => r.employee_id ?? []));
  for (const r of draft.rows) {
    if (r.employee_id || r.is_new) continue;
    const key = normalize(r.name);
    const same = workers.filter((_, i) => names[i] === key);
    if (same.length === 1 && !used.has(same[0]!.id)) { r.employee_id = same[0]!.id; used.add(r.employee_id); }
  }
  for (const [index, r] of draft.rows.entries()) {
    if (r.employee_id || r.is_new) continue;
    const m = matchWorker(r.name, workers.filter((w) => !used.has(w.id)));
    const options = m.kind === 'ask' ? m.items : m.kind === 'one' ? [m.item] : [];
    if (options.length) {
      draft.ask = { kind: 'worker', index, options: options.map((w) => ({ id: w.id, label: `${w.name} (${w.code})` })) };
      return draft;
    }
  }
  if (!draft.month && draft.rows.some((r) => r.pay)) draft.ask = { kind: 'month' };
  return draft;
}

const FINISH: Bi = {
  en: 'A salary file is still waiting. Reply YES to save it or NO to cancel it. After that, send this again.',
  te: 'జీతాల ఫైల్ ఇంకా వేచి ఉంది. సేవ్ చేయాలంటే "అవును", వద్దంటే "వద్దు" అని పంపండి. తర్వాత దీన్ని మళ్ళీ పంపండి.',
};

export function salaryStep(text: string, draft: SalaryDraft, workers: SalaryWorker[], today: string): SalaryStep {
  const t = plainDigits(text).trim();
  const ask = draft.ask;
  if (ask?.kind === 'worker') {
    if (/^cancel$/i.test(t)) return { action: 'cancel' };
    const row = draft.rows[ask.index]!;
    if (isNewWord(t)) {
      row.is_new = true;
      // "all new": the rest of the unclear names as well.
      if (/\ball\b/i.test(t) || saysEveryone(t)) {
        for (;;) { const next = resolveSalary(draft, workers).ask; if (next?.kind !== 'worker') break; draft.rows[next.index]!.is_new = true; }
      }
      return { action: 'draft', draft: resolveSalary(draft, workers) };
    }
    const pick = /^\d+$/.test(t) ? ask.options[Number(t) - 1] : undefined;
    if (!pick) return { action: 'draft', draft, note: { en: 'Please reply with a number from the list, NEW, or CANCEL.', te: 'లిస్ట్‌లోని నంబర్ పంపండి. లేదా NEW, లేదా CANCEL అని పంపండి.' } };
    row.employee_id = pick.id;
    return { action: 'draft', draft: resolveSalary(draft, workers) };
  }
  if (isNo(t)) return { action: 'cancel' };

  const month = findMonth(t);
  const work = t.match(/^(?:type of )?(?:work|job|trade|పని)(?: is)?(?:\s*[:=-]\s*|\s+)(\D{2,60})$/iu);
  const joining = /^(?:joining|joined|join|చేరిన)/iu.test(t) ? findDate(t) : null;
  if (joining) {
    if (joining > today) return { action: 'say', text: { en: 'The joining date cannot be in the future.', te: 'చేరిన తేదీ రాబోయే తేదీ కాకూడదు.' } };
    draft.joined = joining;
    return { action: 'draft', draft };
  }
  if (month && draft.rows.some((r) => r.pay)) {
    if (month > today.slice(0, 7)) return { action: 'say', text: { en: `${monthIn('en', month)} has not started yet. Which month is this file for?`, te: `${monthIn('te', month)} ఇంకా మొదలు కాలేదు. ఈ ఫైల్ ఏ నెలది?` } };
    if (draft.joined === `${draft.month}-01` || !draft.month) draft.joined = `${month}-01`;
    draft.month = month;
    return { action: 'draft', draft: resolveSalary(draft, workers) };
  }
  if (ask?.kind === 'month') return { action: 'draft', draft, note: { en: 'I did not understand the month.', te: 'నెల అర్థం కాలేదు.' } };
  if (isYes(t)) return { action: 'confirm' };
  if (work) { draft.trade = work[1]!.trim(); return { action: 'draft', draft }; }
  return { action: 'say', text: FINISH };
}

/** The question or the summary. Sets set_rate, so store the draft after calling this. */
export function salaryReply(draft: SalaryDraft, workers: SalaryWorker[], state: MonthState, note?: Bi): string {
  const ask = draft.ask;
  const top = (b: Bi) => { const all = joinBi([note, b], '\n\n')!; return both(all.en, all.te); };
  if (ask?.kind === 'worker') {
    const r = draft.rows[ask.index]!;
    return top({
      en: `Line ${r.no} of the file is "${r.name}". Is this the same person as:\n${ask.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\n\nReply with the number, or NEW if this is a different person. ALL NEW means every other unclear name is new too. CANCEL stops.`,
      te: `ఫైల్‌లో ${r.no} వ లైన్ "${r.name}". పై లిస్ట్‌లో ఉన్నది ఈ మనిషేనా? అయితే ఆ నంబర్ పంపండి. వేరే మనిషి అయితే NEW అని పంపండి. తెలియని పేర్లన్నీ కొత్తవే అయితే ALL NEW అని పంపండి. ఆపడానికి CANCEL అని పంపండి.`,
    });
  }
  if (ask?.kind === 'month') return top({ en: 'Which month is this file for? For example: October 2026', te: 'ఈ ఫైల్ ఏ నెలది? ఉదాహరణకు: October 2026' });

  const byId = new Map(workers.map((w) => [w.id, w]));
  for (const r of draft.rows) {
    const w = r.employee_id ? byId.get(r.employee_id) : undefined;
    r.set_rate = Boolean(w && r.rate && w.method === draft.method && w.rate !== r.rate && !state.later);
  }
  const fresh = draft.rows.filter((r) => !r.employee_id);
  const changed = draft.rows.filter((r) => r.set_rate);
  const pay = draft.month ? draft.rows.filter((r) => r.pay) : [];
  const sum = (f: (r: SalaryDraftRow) => number) => pay.reduce((t, r) => t + f(r), 0);
  const replaced = pay.filter((r) => r.employee_id && state.existing.includes(r.employee_id)).length;
  const per = draft.method === 'daily' ? { en: 'a day', te: 'రోజుకు' } : { en: 'a month', te: 'నెలకు' };
  const totals = draft.problems.flatMap((p) => (p.kind === 'total' ? [p] : []));
  const rowProblems = draft.problems.flatMap((p) => (p.kind === 'total' ? [] : [p]));

  const text = (lang: Lang, names: number) => {
    const L = (en: string, te: string) => (lang === 'te' ? te : en);
    const list = (rows: SalaryDraftRow[], line: (r: SalaryDraftRow) => string) => [
      ...rows.slice(0, names).map(line),
      ...(rows.length > names && names ? [L(`...and ${rows.length - names} more`, `...ఇంకా ${rows.length - names} మంది`)] : []),
    ];
    const out = [L(`I read ${draft.file}: ${draft.rows.length} workers.`, `${draft.file} చదివాను: ${draft.rows.length} మంది వర్కర్లు.`)];
    if (totals.length) out.push('', L(
      `CAREFUL: ${totals.map((p) => `the lines of "${p.column}" add up to ${rs(p.expected)}, but the file's total says ${rs(p.shown)}`).join('; ')}. Please check before saving.`,
      `జాగ్రత్త: ఫైల్‌లోని మొత్తాలు లైన్ల మొత్తాలతో కలవడం లేదు (${totals.map((p) => `${p.column}: ${rs(p.expected)} / ${rs(p.shown)}`).join('; ')}). సేవ్ చేసే ముందు చూడండి.`
    ));
    if (fresh.length) out.push('', L(`New workers (${fresh.length})${names ? ':' : '.'}`, `కొత్త వర్కర్లు: ${fresh.length}`), ...list(fresh, (r) => `${r.no}. ${r.name}, ${rs(r.rate!)}`));
    if (fresh.length) out.push(L(
      `The amount is ${per.en}. The file does not say everything, so I will put work "${draft.trade}" and joining date ${dayIn('en', draft.joined)}. To change this for all of them, type for example "work: Electrician" or "joining: 15/08/2026".`,
      `మొత్తం ${per.te}. ఫైల్‌లో లేనివి ఇలా రాస్తాను: పని "${draft.trade}", చేరిన తేదీ ${dayIn('te', draft.joined)}. అందరికీ మార్చాలంటే "work: Electrician" లేదా "joining: 15/08/2026" అని పంపండి.`
    ));
    if (draft.rows.length > fresh.length) out.push('', L(`Already in the dashboard: ${draft.rows.length - fresh.length}.`, `ఇప్పటికే డాష్‌బోర్డ్‌లో ఉన్నవారు: ${draft.rows.length - fresh.length}.`));
    if (changed.length) out.push('', L(`Wage changes (${changed.length})${names ? ':' : '.'}`, `కూలి మారేవారు: ${changed.length}`), ...list(changed, (r) => `${r.name}: ${rs(byId.get(r.employee_id!)!.rate)} → ${rs(r.rate!)}`));
    if (pay.length) {
      const wages = sum((r) => r.base! - deductions(r)), ot = sum((r) => r.ot ?? 0), other = sum((r) => (r.esi ?? 0) + (r.tds ?? 0));
      const none = draft.rows.length - pay.length;
      out.push('', L(`Pay for ${monthIn('en', draft.month!)}, ${pay.length} workers:`, `${monthIn('te', draft.month!)} జీతం, ${pay.length} మంది:`),
        `${L('Wages after PF and PT', 'PF, PT పోగా జీతం')}: ${rs(wages)}`,
        `${L('Overtime', 'ఓవర్‌టైమ్')}: ${rs(ot)}`,
        `${L('Workers get', 'వర్కర్లకు ఇచ్చేది')}: ${rs(wages + ot)}`,
        `PF ${rs(sum((r) => r.pf ?? 0))}, PT ${rs(sum((r) => r.pt ?? 0))}${other ? `, ESI/TDS ${rs(other)}` : ''}`);
      if (none) out.push(L(`No pay in the file for ${none}.`, `${none} మందికి ఫైల్‌లో జీతం లేదు.`));
      if (replaced) out.push(L(`${replaced} of them already have pay for this month. It will be replaced.`, `వీరిలో ${replaced} మందికి ఈ నెల జీతం ఇప్పటికే ఉంది. దాని బదులు ఇది వస్తుంది.`));
    }
    if (rowProblems.length) out.push('', L('These lines do not add up in the file:', 'ఫైల్‌లో ఈ లైన్ల లెక్క కలవడం లేదు:'),
      ...rowProblems.slice(0, 5).map((p) => `${p.no}. ${p.name}: ${p.kind === 'cost' ? L('expenditure', 'మొత్తం ఖర్చు') : L('total', 'మొత్తం')} ${rs(p.shown)}, ${L('should be', 'ఉండాల్సింది')} ${rs(p.expected)}`),
      ...(rowProblems.length > 5 ? [L(`...and ${rowProblems.length - 5} more`, `...ఇంకా ${rowProblems.length - 5}`)] : []));
    if (draft.unsaved && pay.length) out.push('', L(`Not saved, the dashboard has no place for it yet: ${draft.unsaved.en}.`, `ఇవి సేవ్ కావు: ${draft.unsaved.te}.`));
    out.push('', L('Reply YES to save, or NO to cancel.', 'సేవ్ చేయాలంటే "అవును", వద్దంటే "వద్దు" అని పంపండి.'));
    return out.join('\n');
  };
  const extra = (s: string, lang: Lang) => (note ? `${note[lang]}\n\n${s}` : s);
  // The names are listed once, and only as many as leave room for the Telugu.
  const te = extra(text('te', 0), 'te');
  for (const names of [100, 70, 50, 30, 15]) {
    const reply = both(extra(text('en', names), 'en'), te);
    if (reply.endsWith(te)) return reply;
  }
  return both(extra(text('en', 5), 'en'), te);
}
