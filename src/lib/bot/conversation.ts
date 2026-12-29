import { formatINR } from '@/lib/calculations/currency';
import { formatDay, isIsoDate, shiftDate } from '@/lib/daily/dates';
import { MAX_WORKERS, type ExtractedWorker, type Extraction } from './extraction';
import { matchSite, matchWorker, normalize, sound, type Named } from './match';
import { hasTelugu, isNewWord, plainDigits, saysEveryone, TELUGU_HELP, TELUGU_NO, TELUGU_YES, teluguDelete, withoutEveryone } from './telugu';

/**
 * The bot's conversation rules, with no database or network access so they can
 * be tested directly (tests/bot.test.ts). handler.ts loads the data, calls
 * step(), and stores the returned draft.
 */
/** siteId: the project they are assigned to today, if any. */
export interface WorkerOption extends Named { code: string; trade: string; siteId?: string | null }

/** Field names match fn_save_daily_entry (0021); keys starting with _ are ignored by it. */
export interface DraftEntry {
  mode: 'add' | 'set' | 'delete';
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
  // indexes: every entry the same question is about, so many workers get one question.
  | { kind: 'new_worker'; index: number; indexes?: number[] }
  | { kind: 'site'; index: number; indexes?: number[]; options: { id: string; label: string }[] };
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
  | { action: 'say'; text: string }
  | { action: 'help' }
  | { action: 'unclear' };

const YES = /^(yes|y|yeah|yep|ok|okay|k|save|save it|correct|confirm|confirmed|done|haan|ha|👍|✅)$/;
const NO = /^(no|n|cancel|stop|clear|delete|dont save|do not save|nahi)$/;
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
    .filter((w) => w && !hasTelugu(w) && !/^(rs|rupees?|inr|per|day|daily|wages?|salary|phone|mobile|number|no|is|his|her|he|she|a|an|the|and|job|work|works|as|for|trade|only|name|skip|none|not|dont|know|have|yes|ok)$/.test(w))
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

const clashes = (e: DraftEntry, w: ExtractedWorker) =>
  MONEY.some((k) => w[k] !== null && e[k] !== undefined) || Boolean((w.phone && e.phone) || (w.daily_wage && e._wage) || (w.job && e.work) || (w.site && e._site));

const labelOf = (w: WorkerOption) => `${w.name} (${w.trade}, ${w.code})`;
const isWorkDay = (e: DraftEntry) => Boolean(e.new_employee || e.work || e.days_planned || e.coming_from || e.stay_details || e.transport || e.food || e.stay || e.other) || e.advance === undefined;

const siteKey = (e: DraftEntry) => normalize(e._site ?? '');

/** Fills in what can be worked out and stops at the first thing only a person can answer. */
export function resolveDraft(draft: Draft, ctx: Context): Draft {
  draft.ask = null;
  // Who each entry is about.
  for (const [index, e] of draft.entries.entries()) {
    if (e.employee_id || e.new_employee) continue;
    const m = e._wantsNew ? { kind: 'none' as const } : matchWorker(e._name, ctx.workers);
    if (m.kind === 'ask') {
      draft.ask = { kind: 'worker', index, options: m.items.map((w) => ({ id: w.id, label: labelOf(w) })) };
      return draft;
    }
    if (m.kind === 'one') { e.employee_id = m.item.id; e._label = labelOf(m.item); }
    else e.new_employee = { full_name: e._name };
  }

  // Wage and job of all new workers, asked together.
  const incomplete: number[] = [];
  for (const [index, e] of draft.entries.entries()) {
    const n = e.new_employee;
    if (!n) continue;
    n.phone = e.phone ?? n.phone ?? null;
    n.address = e.address ?? n.address ?? null;
    n.trade = e._trade ?? n.trade ?? null;
    n.daily_wage = e._wage ?? n.daily_wage ?? null;
    if (!n.daily_wage || !n.trade) incomplete.push(index);
  }
  if (incomplete.length) { draft.ask = { kind: 'new_worker', index: incomplete[0]!, indexes: incomplete }; return draft; }

  // Sites that were named.
  for (const [index, e] of draft.entries.entries()) {
    if (!e._site || e._siteDone) continue;
    const m = matchSite(e._site, ctx.sites);
    if (m.kind === 'ask') {
      const indexes = draft.entries.flatMap((o, i) => (!o._siteDone && siteKey(o) === siteKey(e) ? [i] : []));
      draft.ask = { kind: 'site', index, indexes, options: m.items.map((s) => ({ id: s.id, label: s.name })) };
      return draft;
    }
    if (m.kind === 'one') { e.project_id = m.item.id; e._siteLabel = m.item.name; }
    else e.site_name = e._site;
    e._siteDone = true;
  }

  // No site mentioned: use the one they are assigned to, otherwise ask. Not
  // for corrections, days already entered, or a message only about an advance.
  const noSite: number[] = [];
  for (const [index, e] of draft.entries.entries()) {
    if (e._site || e._siteDone || e.mode !== 'add' || !ctx.sites.length || !isWorkDay(e) || ctx.entered.includes(`${e.employee_id}|${e.entry_date}`)) continue;
    const assigned = ctx.workers.find((w) => w.id === e.employee_id)?.siteId;
    const site = assigned ? ctx.sites.find((s) => s.id === assigned) : undefined;
    if (!site) { noSite.push(index); continue; }
    e.project_id = site.id;
    e._siteLabel = site.name;
    e._siteDone = true;
  }
  if (noSite.length) draft.ask = { kind: 'site', index: noSite[0]!, indexes: noSite, options: ctx.sites.slice(0, 9).map((s) => ({ id: s.id, label: s.name })) };
  return draft;
}

function pickOption(text: string, options: { id: string; label: string }[]): string | null {
  const t = normalize(text);
  const n = t.match(/^(?:number |option )?(\d{1,2})$/);
  if (n) return options[Number(n[1]) - 1]?.id ?? null;
  const hits = options.filter((o) => normalize(o.label).includes(t));
  return t.length > 1 && hits.length === 1 ? hits[0]!.id : null;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "Kumar 700 electrician, Ravi 800 mason" -> the text belonging to each worker.
 * Empty when no worker is named, or when the details come before the names.
 */
function splitByName(text: string, entries: DraftEntry[]): { e: DraftEntry; part: string }[] {
  const first = (e: DraftEntry) => normalize(e._name).split(' ')[0]!;
  const names = entries.flatMap((e) => [
    { e, name: e._name },
    ...(first(e).length > 2 && entries.filter((o) => first(o) === first(e)).length === 1 ? [{ e, name: first(e) }] : []),
  ]).sort((a, b) => b.name.length - a.name.length); // "Ramesh Kumar" before "Kumar"
  const spots: { e: DraftEntry; start: number; end: number }[] = [];
  for (const { e, name } of names) {
    if (spots.some((s) => s.e === e)) continue;
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'giu'))) {
      const start = m.index, end = start + m[0].length;
      if (spots.some((s) => start < s.end && s.start < end)) continue;
      spots.push({ e, start, end });
      break;
    }
  }
  spots.sort((a, b) => a.start - b.start);
  if (!spots.length || /\d{3}/.test(text.slice(0, spots[0]!.start))) return [];
  return spots.map((s, i) => ({ e: s.e, part: text.slice(s.end, spots[i + 1]?.start) }));
}

/** Tries to use the message as the answer to the open question. */
function answer(draft: Draft, ask: Ask, text: string, x: Extraction | null): boolean {
  const e = draft.entries[ask.index];
  if (!e) return false;
  const t = normalize(text);
  if (ask.kind === 'worker') {
    if (isNewWord(text) && t.length < 40 && e.mode !== 'delete') {
      e._wantsNew = true;
      e.new_employee = { full_name: e._name };
      return true;
    }
    const read = hasTelugu(text) && x?.workers.length === 1 ? x.workers[0]!.name : null;
    const id = pickOption(text, ask.options) ?? (read ? pickOption(read, ask.options) : null);
    if (!id) return false;
    e.employee_id = id;
    e._label = ask.options.find((o) => o.id === id)!.label;
    return true;
  }
  const all = (ask.indexes ?? [ask.index]).map((i) => draft.entries[i]!);
  if (ask.kind === 'site') {
    const choose = (entry: DraftEntry, said: string): boolean => {
      if (/^(0|none|other|new|no)$/.test(normalize(said))) { entry.site_name = entry._site; entry._siteDone = true; return true; }
      const id = pickOption(said, ask.options);
      if (!id) return false;
      entry.project_id = id;
      entry._siteLabel = ask.options.find((o) => o.id === id)!.label;
      entry._siteDone = true;
      return true;
    };
    const said = all.length > 1 ? withoutEveryone(t).replace(/\b(for |at )?(all|everyone|everybody|both)( of them)?\b/g, ' ').trim() || t : text;
    if (all.filter((entry) => choose(entry, said)).length) return true;
    const read = hasTelugu(text) && x?.workers.length === 1 && !x.workers[0]!.name ? x.workers[0]!.site : null;
    if (read && all.filter((entry) => choose(entry, read)).length) return true;
    // "Kumar 1, Ravi 2": all or nothing, so a half-understood answer goes to the AI's reading instead.
    const parts = all.length > 1 ? splitByName(text, all) : [];
    const known = (part: string) => /^(0|none)$/.test(normalize(part)) || pickOption(part, ask.options) !== null;
    if (!parts.length || !parts.every((p) => known(p.part))) return false;
    parts.forEach((p) => choose(p.e, p.part));
    return true;
  }

  const give = (entry: DraftEntry, d: { wage?: number; trade?: string; phone?: string }): boolean => {
    if (d.wage) entry._wage = d.wage;
    if (d.trade) entry._trade = d.trade;
    if (d.phone) entry.phone = d.phone;
    return Boolean(d.wage || d.trade || d.phone);
  };
  if (all.length > 1) {
    if (/\b(transport|travel|food|meals?|stay|room|advance|site)\b/.test(t)) return false; // more than an answer: the AI reads it
    const parts = splitByName(text, all);
    if (parts.length) return parts.filter((p) => give(p.e, parseNewWorkerAnswer(p.part))).length > 0;
    if (x?.workers.some((w) => w.name)) return false;
    if (/\b(all|everyone|everybody|each|both)\b/.test(t) || saysEveryone(text)) {
      const same = parseNewWorkerAnswer(withoutEveryone(text).replace(/\b(all|everyone|everybody|each|both|of|them|are|same)\b/gi, ' '));
      if (hasTelugu(text) && x?.workers.length === 1 && x.workers[0]!.job) same.trade = x.workers[0]!.job;
      delete same.phone;
      return all.filter((entry) => give(entry, same)).length > 0;
    }
    // One line for each worker, in the order they were asked.
    const lines = text.split(/[\n;]+/).map((l) => l.replace(/^\s*\d{1,2}[.)]\s+/, '').trim()).filter(Boolean);
    return lines.length === all.length && all.filter((entry, i) => give(entry, parseNewWorkerAnswer(lines[i]!))).length > 0;
  }

  const w = x?.workers.length === 1 ? x.workers[0]! : null;
  if (w?.name && sound(w.name) !== sound(e._name)) return false; // they moved on to somebody else
  const guess = parseNewWorkerAnswer(text.replace(new RegExp(`\\b${escapeRegExp(e._name)}\\b`, 'gi'), ' '));
  if (w?.address) e.address = w.address;
  return give(e, { wage: w?.daily_wage ?? guess.wage, trade: w?.job ?? guess.trade, phone: w?.phone ?? guess.phone });
}

/**
 * "Delete Kumar's entry for yesterday", "remove Kumar and Ravi". Read here and
 * not by the AI, so that nothing is ever deleted because of a misreading.
 * null: not a request to delete an entry ("remove food for Kumar" is a correction).
 */
export function parseDelete(text: string, x: Extraction | null, today: string): { names: string[]; date: string } | 'unclear' | null {
  const telugu = teluguDelete(text);
  if (telugu) {
    const names = x?.workers.flatMap((w) => (w.name ? [w.name] : [])) ?? [];
    if (!names.length && x?.question_worker) names.push(x.question_worker);
    const said = telugu.day === 'other' ? x?.date : telugu.day ?? 'today';
    if (!names.length || !said) return 'unclear';
    // The AI read another day than the words we know: ask instead of deleting the wrong day.
    if (telugu.day !== 'other' && x?.date && resolveDate(x.date, today).date !== resolveDate(said, today).date) return 'unclear';
    const { date, note } = resolveDate(said, today);
    return note ? 'unclear' : { names, date };
  }
  const m = text.trim().match(/^(?:please\s+)?(?:delete|remove|erase)\s+(.+)$/is);
  if (!m) return null;
  let rest = m[1]!;
  if (/\b(food|meals?|transport|travel|stay|room|other|advance|money|amount|spending|expenses?|site|job|phone|number|notes?|address|wages?|days)\b/i.test(rest)) return null;
  const otherDay = /\d|\b(mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun)(day)?\b|\b(week|month|ago|before)\b/i;
  const iso = rest.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  rest = rest.replace(/\d{4}-\d{2}-\d{2}/g, ' ');
  const said = iso ?? rest.match(/\b(today|yesterday)/i)?.[1] ?? (otherDay.test(rest) ? x?.date : null);
  if (!said && otherDay.test(rest)) return 'unclear'; // some date we could not read
  const { date, note } = resolveDate(said ?? null, today);
  if (note) return 'unclear'; // never fall back to today for a deletion
  const names = rest.split(/,|&|\n|\band\b/i).map((part) => normalize(part.replace(/['’]s\b/gi, ' '))
    .split(' ')
    .filter((w) => !/^(\d+(st|nd|rd|th)?|today|todays|yesterday|yesterdays|entry|entries|record|records|day|data|details|the|a|this|that|for|of|on|from|dated?|please|(mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tue|wed|thu|fri|sat|sun|week|month|ago|before|worker|workers|whole|full|last|saved|all|everyone|everybody|everything|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/.test(w))
    .join(' ')).filter(Boolean);
  return names.length ? { names, date } : 'unclear';
}

const isNamed = (e: DraftEntry, name: string) => sound(e._name) === sound(name) || Boolean(e._label && normalize(e._label).startsWith(normalize(name)));

const ASK_DELETE = 'Whose entry should I delete, and for which day? For example:\nDelete Kumar\'s entry for today';

const clone = (d: Draft): Draft => JSON.parse(JSON.stringify(d)) as Draft;

export function step(message: string, x: Extraction | null, pending: Draft | null, ctx: Context): Step {
  const text = plainDigits(message);
  const t = normalize(text) || text.trim();
  const plain = t.replace(/ (please|sir|madam|andi|అండి|ప్లీజ్)$/, '');
  const yes = YES.test(plain) || TELUGU_YES.has(plain);
  if ((NO.test(plain) || TELUGU_NO.has(plain)) && pending?.ask?.kind !== 'site') return { action: 'cancel' };
  if (/^(cancel|stop)$/.test(plain)) return { action: 'cancel' };
  if (HELP.test(plain) || TELUGU_HELP.has(plain)) return { action: 'help' };
  const report = plain.match(REPORT);
  if (report) return { action: 'report', date: resolveDate(report[1] ?? null, ctx.today).date };

  const removal = parseDelete(text, x, ctx.today);
  if (removal === 'unclear') return { action: 'say', text: ASK_DELETE };
  if (removal) {
    const draft: Draft = pending ? clone(pending) : { entries: [], ask: null };
    const unknown: string[] = [];
    for (const name of removal.names) {
      const waiting = draft.entries.findIndex((e) => e.mode !== 'delete' && isNamed(e, name));
      if (waiting >= 0) { draft.entries.splice(waiting, 1); continue; } // not saved yet: just leave it out
      if (matchWorker(name, ctx.workers).kind === 'none') { unknown.push(name); continue; }
      if (!draft.entries.some((e) => e.mode === 'delete' && e.entry_date === removal.date && isNamed(e, name))) draft.entries.push({ mode: 'delete', entry_date: removal.date, _name: name });
    }
    const note = unknown.length ? `I cannot find a worker called ${unknown.join(' or ')}.` : undefined;
    if (!draft.entries.length) return note && !pending ? { action: 'say', text: note } : { action: 'cancel' };
    return { action: 'draft', draft: resolveDraft(draft, ctx), ...(note ? { note } : {}) };
  }

  if (pending) {
    const draft = clone(pending);
    if (draft.ask) {
      if (answer(draft, draft.ask, text, x)) return { action: 'draft', draft: resolveDraft(draft, ctx) };
      if (yes) return { action: 'draft', draft, note: 'I need this answer before I can save.' };
    } else if (yes) {
      return { action: 'confirm' };
    }
  } else if (yes) {
    return { action: 'unclear' };
  }

  if (!x) return { action: 'unclear' };
  if (x.intent === 'help') return { action: 'help' };
  // Reached only when the words above did not say so plainly.
  if (x.intent === 'delete') return { action: 'say', text: ASK_DELETE };
  if (x.intent === 'question') return { action: 'question', worker: x.question_worker, period: x.question_period };
  if (x.intent === 'report') return { action: 'report', date: resolveDate(x.date, ctx.today).date };

  // The AI alone can never confirm or cancel: only the plain words above can.
  const { date, note } = resolveDate(x.date, ctx.today);
  const draft: Draft = pending ? clone(pending) : { entries: [], ask: null };
  let changed = false;
  const added = new Set<DraftEntry>();
  for (const w of x.workers) {
    const hasDetails = Boolean(w.site || w.job || w.days || w.coming_from || w.stay_details || w.notes || w.daily_wage || w.phone || w.address) || MONEY.some((k) => w[k] !== null);
    const target = w.name
      // The same name twice in one message with different details is two people, not one overwritten.
      ? draft.entries.find((e) => e.mode !== 'delete' && isNamed(e, w.name!) && !(added.has(e) && clashes(e, w)))
      : draft.entries.length === 1 && draft.entries[0]!.mode !== 'delete' ? draft.entries[0] : undefined;
    if (target) {
      if (x.date) target.entry_date = date;
      if (hasDetails || x.date) { applyDetails(target, w); changed = true; }
      continue;
    }
    if (!w.name) continue;
    const entry: DraftEntry = { mode: x.intent === 'correct' ? 'set' : 'add', entry_date: date, _name: w.name, ...(w.is_new ? { _wantsNew: true } : {}) };
    applyDetails(entry, w);
    draft.entries.push(entry);
    added.add(entry);
    changed = true;
  }
  if (!changed) return pending ? { action: 'draft', draft: pending, note: 'Sorry, I did not understand that.' } : { action: 'unclear' };
  const notes = [note, x.workers.length >= MAX_WORKERS && `I can read ${MAX_WORKERS} workers at a time. If you sent more, please send the rest in another message.`].filter(Boolean).join('\n');
  return { action: 'draft', draft: resolveDraft(draft, ctx), ...(notes ? { note: notes } : {}) };
}

const rs = (n: number) => formatINR(n, { decimals: Number.isInteger(n) ? 0 : 2 });
const LABEL = { transport: 'Transport', food: 'Food', stay: 'Stay', other: 'Other', advance: 'Advance (cut from wages)' } as const;

export function describeEntry(e: DraftEntry, today: string, existing?: Existing | null): string {
  const lines: string[] = [];
  const day = e.entry_date === today ? 'today' : e.entry_date === shiftDate(today, -1) ? 'yesterday' : null;
  lines.push(`${e._label ?? `${e.new_employee?.full_name ?? e._name} (NEW worker)`}`);
  lines.push(`Date: ${formatDay(e.entry_date)}${day ? ` (${day})` : ''}`);
  if (e.mode === 'delete') {
    if (existing) lines.push(`Spent: ${rs(existing.expense)}${existing.advance ? `, advance: ${rs(existing.advance)}` : ''}`);
    lines.push('This whole entry will be DELETED.');
    return lines.join('\n');
  }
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

/** One line for each worker, for messages too long for Telegram. */
function describeShort(e: DraftEntry): string {
  const name = e._label?.replace(/ \(.*/, '') ?? `${e.new_employee?.full_name ?? e._name} (NEW, wage ${rs(e.new_employee?.daily_wage ?? 0)})`;
  if (e.mode === 'delete') return `DELETE ${name}, ${formatDay(e.entry_date)}`;
  const money = MONEY.filter((k) => e[k]).map((k) => `${k} ${rs(e[k]!)}`).join(', ');
  return `${e.mode === 'set' ? 'CHANGE ' : ''}${name}: ${[e._siteLabel ?? e.site_name, money || 'no money'].filter(Boolean).join(', ')}`;
}

const missingOf = (e: DraftEntry, example = ['700', 'electrician', '9876543210']): [string, string][] => {
  const n = e.new_employee!;
  return [
    !n.daily_wage && ['daily wage', example[0]!],
    !n.trade && ['job', example[1]!],
    !n.phone && ['phone number', example[2]!],
  ].filter((m): m is [string, string] => Boolean(m));
};
const join = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]!);

export function describeDraft(draft: Draft, today: string, existing: (Existing | null)[], note?: string): string {
  const parts: string[] = [];
  if (note) parts.push(note);
  const ask = draft.ask;
  if (ask) {
    const e = draft.entries[ask.index]!;
    const all = (('indexes' in ask && ask.indexes) || [ask.index]).map((i) => draft.entries[i]!);
    const named = join(all.map((a) => a._name));
    if (draft.entries.length > 1) parts.push(`I read ${draft.entries.length} workers: ${draft.entries.map((d) => d._name).join(', ')}.`);
    const list = 'options' in ask ? ask.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n') : '';
    if (ask.kind === 'worker') parts.push(`Which ${e._name}?\n${list}\n\nReply with the number${e.mode === 'delete' ? '' : ', or NEW if this is a new worker'}.`);
    else if (ask.kind === 'site') parts.push(`${e._site ? `Which site is "${e._site}"?` : `Which site ${all.length > 1 ? 'are' : 'is'} ${named} working at?`}\n${list}\n0. None of these\n\n${all.length > 1 ? `Reply with one number for all of them. If they are at different sites, send for example:\n${all[0]!._name} 1, ${all[1]!._name} ${ask.options.length > 1 ? 2 : 0}` : 'Reply with the number.'}`);
    else if (all.length > 1) {
      // Show only what is missing: people send the example back, and a wage in it would replace theirs.
      parts.push(`${all.length} new workers. Please send, in one message:\n${all.map((a) => `- ${a._name}: ${missingOf(a).map((m) => m[0]).join(', ')}`).join('\n')}\n\nExample:\n${all.slice(0, 2).map((a, i) => `${a._name} ${missingOf(a, i ? ['800', 'mason', '9876543211'] : undefined).map((m) => m[1]).join(' ')}`).join('\n')}`);
    } else {
      const missing = missingOf(e);
      parts.push(`${e.new_employee!.full_name} is a new worker. Please send the ${missing.map((m) => m[0]).join(', ')}.\nExample: ${missing.map((m) => m[1]).join(', ')}`);
    }
    return parts.join('\n\n');
  }
  const many = draft.entries.length > 1;
  const end: string[] = [];
  const spent = draft.entries.reduce((sum, e) => sum + (e.mode === 'add' ? (e.transport ?? 0) + (e.food ?? 0) + (e.stay ?? 0) + (e.other ?? 0) : 0), 0);
  if (many && spent) end.push(`All ${draft.entries.length} together: ${rs(spent)}`);
  const deletes = draft.entries.filter((e) => e.mode === 'delete').length;
  end.push(deletes === draft.entries.length
    ? 'Reply YES to delete, or NO to keep.'
    : `Reply YES to save${many ? ` all ${draft.entries.length}` : ''}, NO to cancel, or tell me what to change.${many ? ' To leave someone out, send for example: Remove ' + draft.entries[0]!._name : ''}`);
  const number = (text: string, i: number) => (many ? `${i + 1}) ${text}` : text);
  const full = [...parts, ...draft.entries.map((e, i) => number(describeEntry(e, today, existing[i]), i)), ...end].join('\n\n');
  if (full.length <= 3800) return full; // Telegram's limit is 4096
  return [...parts, draft.entries.map((e, i) => number(describeShort(e), i)).join('\n'), ...end].join('\n\n');
}

export const HELP_TEXT = [
  'Send me the details of one worker, or of many workers in one message, in English or Telugu. For example:',
  '"Kumar came from Hyderabad, transport 500, food 500, working at Microsoft site for 2 days, staying at office."',
  '',
  'For many workers, write each one on a new line.',
  '',
  'I will show you what I understood. Reply YES to save it.',
  '',
  'You can also say:',
  '- "Change Kumar food to 300"',
  '- "Delete Kumar\'s entry for today"',
  '- "Kumar advance 1000" (cut from wages)',
  '- "How much did we spend on Kumar this month?"',
  '- "Send today\'s PDF"',
].join('\n');
