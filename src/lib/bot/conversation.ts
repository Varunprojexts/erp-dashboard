import { formatINR } from '@/lib/calculations/currency';
import { formatDay, isIsoDate, shiftDate } from '@/lib/daily/dates';
import type { ExtractedWorker, Extraction } from './extraction';
import { matchSite, matchWorker, normalize, type Named } from './match';

/**
 * The bot's conversation rules, with no database or network access so they can
 * be tested directly (tests/bot.test.ts). handler.ts loads the data, calls
 * step(), and stores the returned draft.
 */
/** siteId: the project they are assigned to today, if any. */
export interface WorkerOption extends Named { code: string; trade: string; siteId?: string | null }

/** Field names match fn_save_daily_entry (0021); keys starting with _ are ignored by it. */
export interface DraftEntry {
  mode: 'add' | 'set';
  entry_date: string;
  employee_id?: string;
  new_employee?: { full_name: string; phone?: string | null; address?: string | null; trade?: string | null; daily_wage?: number | null };
  project_id?: string;
  site_name?: string;
  work?: string;
  days_planned?: number;
  coming_from?: string;
  stay_details?: string;
  notes?: string;
  phone?: string;
  address?: string;
  transport?: number;
  food?: number;
  stay?: number;
  other?: number;
  advance?: number;
  _name: string;        // as typed
  _label?: string;      // matched worker
  _site?: string;       // as typed
  _siteLabel?: string;  // matched site
  _siteDone?: boolean;
  _trade?: string;      // job and wage given before we know whether the worker is new
  _wage?: number;
  _wantsNew?: boolean;
}
export type Ask =
  | { kind: 'worker'; index: number; options: { id: string; label: string }[] }
  | { kind: 'new_worker'; index: number }
  | { kind: 'site'; index: number; options: { id: string; label: string }[] };
export interface Draft { entries: DraftEntry[]; ask: Ask | null }

export interface Existing { expense: number; advance: number; transport: number; food: number; stay: number; other: number }
/** entered: `${employeeId}|${date}` for days that already have an entry. */
export interface Context { today: string; workers: WorkerOption[]; sites: Named[]; entered: string[] }
export type Step =
  | { action: 'draft'; draft: Draft; note?: string }
  | { action: 'confirm' }
  | { action: 'cancel' }
  | { action: 'question'; worker: string | null; period: Extraction['question_period'] }
  | { action: 'report'; date: string }
  | { action: 'help' }
  | { action: 'unclear' };

const YES = /^(yes|y|yeah|yep|ok|okay|k|save|save it|correct|confirm|confirmed|done|haan|ha|avunu|sare|👍|✅)$/;
const NO = /^(no|n|cancel|stop|clear|delete|dont save|do not save|vaddu|nahi)$/;
const HELP = /^(help|start|hi|hello|hey|namaste|menu)$/;
const REPORT = /^(?:please )?(?:send |give |show )?(?:me )?(?:the )?(today|yesterday)?(?: ?s)? ?(?:the )?(?:daily )?(?:pdf|report)$/;
const MONEY = ['transport', 'food', 'stay', 'other', 'advance'] as const;

export function resolveDate(value: string | null, today: string): { date: string; note?: string } {
  const v = value?.toLowerCase().trim();
  if (!v || v === 'today') return { date: today };
  if (v === 'yesterday') return { date: shiftDate(today, -1) };
  if (isIsoDate(v)) {
    if (v > today) return { date: today, note: 'I cannot save a future date, so I used today.' };
    if (v < shiftDate(today, -60)) return { date: today, note: 'That date is more than 60 days old, so I used today. Please add older days in the dashboard.' };
    return { date: v };
  }
  return { date: today, note: 'I did not understand the date, so I used today.' };
}

/** "700, 9876543210, electrician" in any order. The AI's reading, when there is one, wins. */
export function parseNewWorkerAnswer(text: string): { wage?: number; phone?: string; trade?: string } {
  const phone = text.match(/(?:\+?91[\s-]?)?([6-9]\d{4})[\s-]?(\d{5})(?!\d)/);
  let rest = phone ? text.replace(phone[0], ' ') : text;
  const wage = rest.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/);
  rest = rest.replace(/[\d,.;:/₹+-]+/g, ' ');
  const trade = normalize(rest)
    .split(' ')
    .filter((w) => w && !/^(rs|rupees?|inr|per|day|daily|wages?|salary|phone|mobile|number|no|is|his|her|he|she|a|an|the|and|job|work|works|as|for|trade|only|name|skip|none|not|dont|know|have|yes|ok)$/.test(w))
    .slice(0, 4)
    .join(' ');
  const amount = wage ? Number(wage[0]) : undefined;
  return {
    ...(amount && amount > 0 && amount <= 100_000 ? { wage: amount } : {}),
    ...(phone ? { phone: `${phone[1]}${phone[2]}` } : {}),
    ...(trade ? { trade: trade.charAt(0).toUpperCase() + trade.slice(1) } : {}),
  };
}

function applyDetails(e: DraftEntry, w: ExtractedWorker) {
  if (w.site) { e._site = w.site; e._siteDone = false; delete e.project_id; delete e.site_name; delete e._siteLabel; }
  if (w.days) e.days_planned = w.days;
  if (w.coming_from) e.coming_from = w.coming_from;
  if (w.stay_details) e.stay_details = w.stay_details;
  if (w.notes) e.notes = w.notes;
  if (w.job) { e.work = w.job; e._trade = w.job; }
  if (w.daily_wage) e._wage = w.daily_wage;
  if (w.phone) e.phone = w.phone;
  if (w.address) e.address = w.address;
  for (const k of MONEY) if (w[k] !== null) e[k] = w[k]!;
}

const isWorkDay = (e: DraftEntry) => Boolean(e.new_employee || e.work || e.days_planned || e.coming_from || e.stay_details || e.transport || e.food || e.stay || e.other) || e.advance === undefined;

/** Fills in what can be worked out and stops at the first thing only a person can answer. */
export function resolveDraft(draft: Draft, ctx: Context): Draft {
  draft.ask = null;
  for (const [index, e] of draft.entries.entries()) {
    if (!e.employee_id && !e.new_employee) {
      const m = e._wantsNew ? { kind: 'none' as const } : matchWorker(e._name, ctx.workers);
      if (m.kind === 'ask') {
        draft.ask = { kind: 'worker', index, options: m.items.map((w) => ({ id: w.id, label: `${w.name} (${w.trade}, ${w.code})` })) };
        return draft;
      }
      if (m.kind === 'one') { e.employee_id = m.item.id; e._label = `${m.item.name} (${m.item.trade}, ${m.item.code})`; }
      else e.new_employee = { full_name: e._name };
    }
    if (e.new_employee) {
      const n = e.new_employee;
      n.phone = e.phone ?? n.phone ?? null;
      n.address = e.address ?? n.address ?? null;
      n.trade = e._trade ?? n.trade ?? null;
      n.daily_wage = e._wage ?? n.daily_wage ?? null;
      if (!n.daily_wage || !n.trade) { draft.ask = { kind: 'new_worker', index }; return draft; }
    }
    if (e._site && !e._siteDone) {
      const m = matchSite(e._site, ctx.sites);
      if (m.kind === 'ask') {
        draft.ask = { kind: 'site', index, options: m.items.map((s) => ({ id: s.id, label: s.name })) };
        return draft;
      }
      if (m.kind === 'one') { e.project_id = m.item.id; e._siteLabel = m.item.name; }
      else e.site_name = e._site;
      e._siteDone = true;
    }
    // No site mentioned: use the one they are assigned to, otherwise ask. Not
    // for corrections, days already entered, or a message only about an advance.
    if (!e._site && !e._siteDone && e.mode === 'add' && ctx.sites.length && isWorkDay(e) && !ctx.entered.includes(`${e.employee_id}|${e.entry_date}`)) {
      const assigned = ctx.workers.find((w) => w.id === e.employee_id)?.siteId;
      const site = assigned ? ctx.sites.find((s) => s.id === assigned) : undefined;
      if (!site) {
        draft.ask = { kind: 'site', index, options: ctx.sites.slice(0, 9).map((s) => ({ id: s.id, label: s.name })) };
        return draft;
      }
      e.project_id = site.id;
      e._siteLabel = site.name;
      e._siteDone = true;
    }
  }
  return draft;
}

function pickOption(text: string, options: { id: string; label: string }[]): string | null {
  const t = normalize(text);
  const n = t.match(/^(?:number |option )?(\d{1,2})$/);
  if (n) return options[Number(n[1]) - 1]?.id ?? null;
  const hits = options.filter((o) => normalize(o.label).includes(t));
  return t.length > 1 && hits.length === 1 ? hits[0]!.id : null;
}

/** Tries to use the message as the answer to the open question. */
function answer(draft: Draft, ask: Ask, text: string, x: Extraction | null): boolean {
  const e = draft.entries[ask.index];
  if (!e) return false;
  const t = normalize(text);
  if (ask.kind === 'worker') {
    if (/\bnew\b/.test(t) && t.length < 40) {
      e._wantsNew = true;
      e.new_employee = { full_name: e._name };
      return true;
    }
    const id = pickOption(text, ask.options);
    if (!id) return false;
    e.employee_id = id;
    e._label = ask.options.find((o) => o.id === id)!.label;
    return true;
  }
  if (ask.kind === 'site') {
    if (/^(0|none|other|new|no)$/.test(t)) { e.site_name = e._site; e._siteDone = true; return true; }
    const id = pickOption(text, ask.options);
    if (!id) return false;
    e.project_id = id;
    e._siteLabel = ask.options.find((o) => o.id === id)!.label;
    e._siteDone = true;
    return true;
  }
  const w = x?.workers.length === 1 ? x.workers[0]! : null;
  if (w?.name && normalize(w.name) !== normalize(e._name)) return false; // they moved on to somebody else
  const guess = parseNewWorkerAnswer(text.replace(new RegExp(`\\b${e._name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), ' '));
  const wage = w?.daily_wage ?? guess.wage;
  const trade = w?.job ?? guess.trade;
  const phone = w?.phone ?? guess.phone;
  if (wage) e._wage = wage;
  if (trade) e._trade = trade;
  if (phone) e.phone = phone;
  if (w?.address) e.address = w.address;
  return Boolean(wage || trade || phone);
}

const clone = (d: Draft): Draft => JSON.parse(JSON.stringify(d)) as Draft;

export function step(text: string, x: Extraction | null, pending: Draft | null, ctx: Context): Step {
  const t = normalize(text) || text.trim();
  const plain = t.replace(/ please$| sir$| madam$/, '');
  if (NO.test(plain) && pending?.ask?.kind !== 'site') return { action: 'cancel' };
  if (/^(cancel|stop)$/.test(plain)) return { action: 'cancel' };
  if (HELP.test(plain)) return { action: 'help' };
  const report = plain.match(REPORT);
  if (report) return { action: 'report', date: resolveDate(report[1] ?? null, ctx.today).date };

  if (pending) {
    const draft = clone(pending);
    if (draft.ask) {
      if (answer(draft, draft.ask, text, x)) return { action: 'draft', draft: resolveDraft(draft, ctx) };
      if (YES.test(plain)) return { action: 'draft', draft, note: 'I need this answer before I can save.' };
    } else if (YES.test(plain)) {
      return { action: 'confirm' };
    }
  } else if (YES.test(plain)) {
    return { action: 'unclear' };
  }

  if (!x) return { action: 'unclear' };
  if (x.intent === 'help') return { action: 'help' };
  if (x.intent === 'question') return { action: 'question', worker: x.question_worker, period: x.question_period };
  if (x.intent === 'report') return { action: 'report', date: resolveDate(x.date, ctx.today).date };

  // The AI alone can never confirm or cancel: only the plain words above can.
  const { date, note } = resolveDate(x.date, ctx.today);
  const draft: Draft = pending ? clone(pending) : { entries: [], ask: null };
  let changed = false;
  for (const w of x.workers) {
    const hasDetails = Boolean(w.site || w.job || w.days || w.coming_from || w.stay_details || w.notes || w.daily_wage || w.phone || w.address) || MONEY.some((k) => w[k] !== null);
    const target = w.name
      ? draft.entries.find((e) => normalize(e._name) === normalize(w.name!) || (e._label && normalize(e._label).startsWith(normalize(w.name!))))
      : draft.entries.length === 1 ? draft.entries[0] : undefined;
    if (target) {
      if (x.date) target.entry_date = date;
      if (hasDetails || x.date) { applyDetails(target, w); changed = true; }
      continue;
    }
    if (!w.name) continue;
    const entry: DraftEntry = { mode: x.intent === 'correct' ? 'set' : 'add', entry_date: date, _name: w.name, ...(w.is_new ? { _wantsNew: true } : {}) };
    applyDetails(entry, w);
    draft.entries.push(entry);
    changed = true;
  }
  if (!changed) return pending ? { action: 'draft', draft: pending, note: 'Sorry, I did not understand that.' } : { action: 'unclear' };
  return { action: 'draft', draft: resolveDraft(draft, ctx), ...(note ? { note } : {}) };
}

const rs = (n: number) => formatINR(n, { decimals: Number.isInteger(n) ? 0 : 2 });
const LABEL = { transport: 'Transport', food: 'Food', stay: 'Stay', other: 'Other', advance: 'Advance (cut from wages)' } as const;

export function describeEntry(e: DraftEntry, today: string, existing?: Existing | null): string {
  const lines: string[] = [];
  const day = e.entry_date === today ? 'today' : e.entry_date === shiftDate(today, -1) ? 'yesterday' : null;
  lines.push(`${e._label ?? `${e.new_employee?.full_name ?? e._name} (NEW worker)`}`);
  lines.push(`Date: ${formatDay(e.entry_date)}${day ? ` (${day})` : ''}`);
  if (e.new_employee) {
    lines.push(`Daily wage: ${rs(e.new_employee.daily_wage ?? 0)}`, `Job: ${e.new_employee.trade}`, `Phone: ${e.new_employee.phone ?? 'not given'}`);
    if (e.new_employee.address) lines.push(`Address: ${e.new_employee.address}`);
  }
  const site = e._siteLabel ?? e.site_name;
  if (site) lines.push(`Site: ${site}${e.days_planned ? `, ${e.days_planned} day${e.days_planned > 1 ? 's' : ''}` : ''}${e.project_id ? '' : ' (not a project in the dashboard yet)'}`);
  else if (e.days_planned) lines.push(`Days: ${e.days_planned}`);
  if (e.work && !e.new_employee) lines.push(`Job: ${e.work}`);
  if (e.coming_from) lines.push(`Coming from: ${e.coming_from}`);
  if (e.stay_details) lines.push(`Stay: ${e.stay_details}`);
  if (e.notes) lines.push(`Note: ${e.notes}`);
  let total = 0;
  for (const k of MONEY) {
    const v = e[k];
    if (v === undefined) continue;
    const was = existing?.[k] ?? 0;
    if (v === 0 && !(e.mode === 'set' && was)) continue;
    lines.push(`${LABEL[k]}: ${rs(v)}${e.mode === 'set' && was && was !== v ? ` (was ${rs(was)})` : ''}`);
    if (k !== 'advance') total += v;
  }
  if (e.mode === 'add') {
    if (total) lines.push(`Total: ${rs(total)}`);
    if (existing) lines.push(`Already saved for this day: ${rs(existing.expense)}. This will be ADDED${total ? `, making ${rs(existing.expense + total)}` : ''}.`);
  } else {
    lines.push(existing ? 'This will REPLACE the old amounts shown.' : 'Nothing was saved for this day before, so this will be a new entry.');
  }
  return lines.join('\n');
}

export function describeDraft(draft: Draft, today: string, existing: (Existing | null)[], note?: string): string {
  const parts: string[] = [];
  if (note) parts.push(note);
  const ask = draft.ask;
  if (ask) {
    const e = draft.entries[ask.index]!;
    const list = 'options' in ask ? ask.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n') : '';
    if (ask.kind === 'worker') parts.push(`Which ${e._name}?\n${list}\n\nReply with the number, or NEW if this is a new worker.`);
    else if (ask.kind === 'site') parts.push(`${e._site ? `Which site is "${e._site}"?` : `Which site is ${e._name} working at?`}\n${list}\n0. None of these\n\nReply with the number.`);
    else {
      const n = e.new_employee!;
      // Show only what is missing: people send the example back, and a wage in it would replace theirs.
      const missing = [
        !n.daily_wage && ['daily wage', '700'],
        !n.trade && ['job', 'electrician'],
        !n.phone && ['phone number', '9876543210'],
      ].filter((m): m is [string, string] => Boolean(m));
      parts.push(`${n.full_name} is a new worker. Please send the ${missing.map((m) => m[0]).join(', ')}.\nExample: ${missing.map((m) => m[1]).join(', ')}`);
    }
    return parts.join('\n\n');
  }
  draft.entries.forEach((e, i) => parts.push(`${draft.entries.length > 1 ? `${i + 1}) ` : ''}${describeEntry(e, today, existing[i])}`));
  parts.push('Reply YES to save, NO to cancel, or tell me what to change.');
  return parts.join('\n\n');
}

export const HELP_TEXT = [
  'Send me one message for each worker. For example:',
  '"Kumar came from Hyderabad, transport 500, food 500, working at Microsoft site for 2 days, staying at office."',
  '',
  'I will show you what I understood. Reply YES to save it.',
  '',
  'You can also say:',
  '- "Change Kumar food to 300"',
  '- "Kumar advance 1000" (cut from his wages)',
  '- "How much did we spend on Kumar this month?"',
  '- "Send today\'s PDF"',
].join('\n');
