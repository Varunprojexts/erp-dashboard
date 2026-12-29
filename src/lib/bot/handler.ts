import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DailyEntryRow, Json } from '@/lib/types/database';
import { formatINR } from '@/lib/calculations/currency';
import { shiftDate, todayInIndia } from '@/lib/daily/dates';
import { listDailyEntries, sumDays } from '@/lib/daily/queries';
import { both, databaseMessageInTelugu, dayIn, joinBi, monthIn, type Bi, type Lang } from './bilingual';
import { draftReply, HELP_TEXT, noWorker, resolveDate, resolveDraft, step, type Context, type Draft, type DraftEntry, type Existing } from './conversation';
import type { Extraction } from './extraction';
import { matchWorker } from './match';
import { blockers, resolveSalary, salaryReply, salaryStep, startSalaryDraft, type MonthState, type SalaryDraft, type SalaryWorker } from './salary';
import { SheetError } from '@/lib/sheet/lines';
import { readSalaryFile } from '@/lib/sheet/salary';

type Admin = ReturnType<typeof createAdminClient>;

export interface BotReply { reply: string; send_pdf: boolean; pdf_date: string | null }
export interface BotMessage { chatId: string; senderName: string; messageId: string; text: string; extraction: Extraction | null; file?: { name: string; bytes: Uint8Array } }

const DRAFT_HOURS = 12;
const say = (reply: string): BotReply => ({ reply, send_pdf: false, pdf_date: null });
const biReply = (b: Bi) => both(b.en, b.te);
const sayBi = (en: string, te: string) => say(both(en, te));
const rs = (n: number) => formatINR(n, { decimals: Number.isInteger(n) ? 0 : 2 });

/** This installation serves one company; the bot writes to that one. */
export async function getBotOrganizationId(admin: Admin): Promise<string> {
  const { data, error } = await admin.from('organizations').select('id').order('created_at').limit(1).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

async function loadContext(admin: Admin, org: string, dates: string[]): Promise<Context> {
  const today = todayInIndia();
  const [workers, sites, assignments, entries] = await Promise.all([
    admin.from('employees').select('id, full_name, employee_code, trade').eq('organization_id', org).is('archived_at', null).order('full_name').limit(1000),
    admin.from('projects').select('id, project_name').eq('organization_id', org).is('archived_at', null)
      .in('status', ['active', 'upcoming', 'on_hold', 'at_risk']).order('project_name').limit(500),
    admin.from('project_assignments').select('employee_id, project_id').eq('organization_id', org).eq('status', 'active')
      .lte('start_date', today).or(`end_date.is.null,end_date.gte.${today}`).limit(1000),
    admin.from('daily_entries').select('employee_id, entry_date').eq('organization_id', org).in('entry_date', dates).limit(1000),
  ]);
  if (workers.error) throw workers.error;
  if (sites.error) throw sites.error;
  if (assignments.error) throw assignments.error;
  if (entries.error) throw entries.error;
  const siteOf = new Map((assignments.data as any[]).map((a) => [a.employee_id as string, a.project_id as string]));
  return {
    today,
    entered: (entries.data as any[]).map((e) => `${e.employee_id}|${e.entry_date}`),
    workers: (workers.data as any[]).map((w) => ({ id: w.id, name: w.full_name, code: w.employee_code, trade: w.trade, siteId: siteOf.get(w.id) ?? null })),
    sites: (sites.data as any[]).map((s) => ({ id: s.id, name: s.project_name })),
  };
}

async function loadExisting(admin: Admin, draft: Draft): Promise<(Existing | null)[]> {
  const known = draft.entries.filter((e) => e.employee_id);
  if (!known.length) return draft.entries.map(() => null);
  const { data, error } = await admin.from('v_daily_entries').select('*')
    .in('employee_id', [...new Set(known.map((e) => e.employee_id!))]).in('entry_date', [...new Set(known.map((e) => e.entry_date))]).limit(1000);
  if (error) throw error;
  const rows = (data ?? []) as DailyEntryRow[];
  return draft.entries.map((e) => {
    const row = rows.find((r) => r.employee_id === e.employee_id && r.entry_date === e.entry_date);
    return row ? {
      expense: Number(row.total_expense), advance: Number(row.advance), transport: Number(row.transport),
      food: Number(row.food), stay: Number(row.stay), other: Number(row.other),
    } : null;
  });
}

const nameOf = (e: DraftEntry) => e._label?.replace(/ \(.*/, '') ?? e.new_employee?.full_name ?? e._name;

async function answerQuestion(admin: Admin, org: string, ctx: Context, name: string | null, period: Extraction['question_period']): Promise<string> {
  const from = { today: ctx.today, yesterday: shiftDate(ctx.today, -1), week: shiftDate(ctx.today, -6), month: `${ctx.today.slice(0, 7)}-01`, all: null }[period];
  const label: Bi = {
    today: { en: 'today', te: 'ఈరోజు' },
    yesterday: { en: 'yesterday', te: 'నిన్న' },
    week: { en: 'in the last 7 days', te: 'గత 7 రోజుల్లో' },
    month: { en: 'this month', te: 'ఈ నెలలో' },
    all: { en: 'in total', te: 'ఇప్పటివరకు' },
  }[period];
  let who: string | null = null;
  let query = admin.from('v_daily_entries').select('*').eq('organization_id', org);
  if (name) {
    const m = matchWorker(name, ctx.workers);
    if (m.kind === 'none') return biReply(noWorker([name]));
    if (m.kind === 'ask') return both(
      `Which ${name}? Please ask again with the full name:\n${m.items.map((w) => `- ${w.name} (${w.code})`).join('\n')}`,
      `${name} అంటే ఎవరు? పై లిస్ట్‌లోని పూర్తి పేరుతో మళ్ళీ అడగండి.`
    );
    who = m.item.name;
    query = query.eq('employee_id', m.item.id);
  }
  if (from) query = query.gte('entry_date', from);
  if (period === 'yesterday') query = query.lte('entry_date', from!);
  const { data, error } = await query.order('entry_date', { ascending: false }).limit(1000);
  if (error) throw error;
  const rows = (data ?? []) as DailyEntryRow[];
  if (!rows.length) return both(`Nothing is saved for ${who ?? 'all workers'} ${label.en}.`, `${who ? `${who}: ` : ''}${label.te} ఏమీ సేవ్ కాలేదు.`);
  const t = sumDays(rows);
  const text = (lang: Lang) => {
    const L = (en: string, te: string) => (lang === 'te' ? te : en);
    const lines = [
      `${who ?? L('all workers', 'అందరు వర్కర్లు')}, ${label[lang]}: ${rs(t.expense)}`,
      L(`Transport ${rs(t.transport)}, food ${rs(t.food)}, stay ${rs(t.stay)}, other ${rs(t.other)}`, `రవాణా ${rs(t.transport)}, భోజనం ${rs(t.food)}, బస ${rs(t.stay)}, ఇతర ఖర్చు ${rs(t.other)}`),
    ];
    if (t.advance) lines.push(`${L('Advances', 'అడ్వాన్స్‌లు')}: ${rs(t.advance)}`);
    if (name) {
      lines.push('', ...rows.slice(0, 7).map((r) => `${dayIn(lang, r.entry_date)}: ${r.site ?? L('no site', 'సైట్ లేదు')}, ${rs(Number(r.total_expense))}`));
      if (rows.length > 7) lines.push(L(`...and ${rows.length - 7} more days`, `...ఇంకా ${rows.length - 7} రోజులు`));
    }
    if (rows.length === 1000) lines.push(L('(Only the latest 1,000 entries are counted. Please check the dashboard for the full total.)', '(చివరి 1,000 ఎంట్రీలు మాత్రమే లెక్కించాను. పూర్తి మొత్తం డాష్‌బోర్డ్‌లో చూడండి.)'));
    return lines.join('\n');
  };
  return both(text('en'), text('te'));
}

const noFunction = (code?: string) => code === 'PGRST202' || code === '42883';

async function loadSalaryWorkers(admin: Admin, org: string): Promise<SalaryWorker[]> {
  const { data, error } = await admin.from('employees').select('id, full_name, employee_code, base_rate, wage_method').eq('organization_id', org).is('archived_at', null).order('full_name').limit(1000);
  if (error) throw error;
  return (data as any[]).map((w) => ({ id: w.id, name: w.full_name, code: w.employee_code, rate: Number(w.base_rate), method: w.wage_method }));
}

async function loadMonth(admin: Admin, org: string, month: string | null): Promise<MonthState> {
  const state: MonthState = { locked: false, existing: [], paid: [], later: false };
  if (!month) return state;
  const { data, error } = await admin.from('payroll_periods').select('id, start_date, status').eq('organization_id', org).gte('start_date', `${month}-01`).limit(200);
  if (error) throw error;
  const periods = data as { id: string; start_date: string; status: string }[];
  const now = periods.find((p) => p.start_date === `${month}-01`);
  const later = periods.filter((p) => p.start_date.slice(0, 7) > month).map((p) => p.id);
  if (now) {
    const entries = await admin.from('payroll_entries').select('employee_id, paid_amount').eq('payroll_period_id', now.id).limit(1000);
    if (entries.error) throw entries.error;
    const rows = entries.data as { employee_id: string; paid_amount: number }[];
    state.locked = !['draft', 'calculated', 'reviewed'].includes(now.status);
    state.existing = rows.map((r) => r.employee_id);
    state.paid = rows.filter((r) => Number(r.paid_amount) > 0).map((r) => r.employee_id);
  }
  if (later.length) {
    // An old sheet must not bring back an old wage.
    const { data: some, error: e } = await admin.from('payroll_entries').select('id').in('payroll_period_id', later).limit(1);
    if (e) throw e;
    state.later = some.length > 0;
  }
  return state;
}

interface Stored { id: string; payload: Json }

/** Stores the draft and asks for YES, or says why it cannot be saved. */
async function offerSalary(admin: Admin, org: string, chatId: string, stored: Stored | null, draft: SalaryDraft, workers: SalaryWorker[], note?: Bi): Promise<BotReply> {
  const wrong = draft.ask ? undefined : blockers(draft);
  const state = draft.ask ? { locked: false, existing: [], paid: [], later: false } : await loadMonth(admin, org, draft.month);
  const paid = draft.rows.filter((r) => r.pay && r.employee_id && state.paid.includes(r.employee_id));
  const stop: Bi | undefined = wrong
    ? { en: `Nothing is saved. ${wrong.en}\n\nPlease correct the file and send it again.`, te: `ఏమీ సేవ్ కాలేదు. ${wrong.te}\n\nఫైల్ సరిచేసి మళ్ళీ పంపండి.` }
    : state.locked
      ? { en: `Nothing is saved. Payroll for ${monthIn('en', draft.month!)} is already approved in the dashboard, so I cannot change it.`, te: `ఏమీ సేవ్ కాలేదు. ${monthIn('te', draft.month!)} జీతాల లెక్క ఇప్పటికే అప్రూవ్ అయింది, కాబట్టి మార్చలేను.` }
      : paid.length
        ? { en: `Nothing is saved. These salaries for ${monthIn('en', draft.month!)} are already marked as paid: ${paid.slice(0, 20).map((r) => r.name).join(', ')}.`, te: `ఏమీ సేవ్ కాలేదు. ${paid.length} మందికి ${monthIn('te', draft.month!)} జీతం ఇప్పటికే ఇచ్చినట్టు ఉంది.` }
        : undefined;
  if (stop) {
    if (stored) {
      const r = await admin.from('bot_drafts').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending');
      if (r.error) throw r.error;
    }
    return say(biReply(stop));
  }
  const reply = salaryReply(draft, workers, state, note);
  const payload = draft as unknown as Json;
  const saved = stored
    ? await admin.from('bot_drafts').update({ payload, updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending')
    : await admin.from('bot_drafts').insert({ organization_id: org, chat_id: chatId, payload });
  if (saved.error) throw saved.error;
  return say(reply);
}

async function respondToFile(admin: Admin, org: string, msg: BotMessage, stored: Stored | null): Promise<BotReply> {
  if (stored && (stored.payload as any).kind !== 'salary') return sayBi(
    'Your earlier message is still waiting. Reply YES to save it or NO to cancel it. After that, send the file again.',
    'మీ ముందు మెసేజ్ ఇంకా వేచి ఉంది. సేవ్ చేయాలంటే "అవును", వద్దంటే "వద్దు" అని పంపండి. తర్వాత ఫైల్ మళ్ళీ పంపండి.'
  );
  let draft: SalaryDraft;
  const today = todayInIndia();
  try { draft = startSalaryDraft(await readSalaryFile(msg.file!.bytes, msg.file!.name, msg.text), msg.file!.name, today); }
  catch (e) {
    if (e instanceof SheetError) return sayBi(e.en, e.te);
    console.error('salary file failed', e);
    return sayBi('I could not read this file. If it is a PDF, please send the Excel file instead.', 'ఈ ఫైల్ చదవలేకపోయాను. ఇది PDF అయితే, దయచేసి Excel ఫైల్ పంపండి.');
  }
  if (draft.month && draft.month > today.slice(0, 7)) draft.month = null;
  const workers = await loadSalaryWorkers(admin, org);
  return offerSalary(admin, org, msg.chatId, stored, resolveSalary(draft, workers), workers);
}

async function respondToSalary(admin: Admin, org: string, msg: BotMessage, stored: Stored): Promise<BotReply> {
  const workers = await loadSalaryWorkers(admin, org);
  const draft = stored.payload as unknown as SalaryDraft;
  const result = salaryStep(msg.text, draft, workers, todayInIndia());
  if (result.action === 'say') return say(biReply(result.text));
  if (result.action === 'draft') return offerSalary(admin, org, msg.chatId, stored, result.draft, workers, result.note);
  if (result.action === 'cancel') {
    const r = await admin.from('bot_drafts').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending');
    if (r.error) throw r.error;
    return sayBi('Cancelled. Nothing was saved.', 'రద్దు చేశాను. ఏమీ సేవ్ కాలేదు.');
  }
  const { data, error } = await admin.rpc('fn_confirm_salary_draft', { p_draft_id: stored.id, p_sender_name: msg.senderName });
  if (error) {
    if (noFunction(error.code)) return sayBi('Not saved: the dashboard\'s database is not ready for salary files yet.', 'సేవ్ కాలేదు: జీతాల ఫైల్స్ కోసం డాష్‌బోర్డ్ డేటాబేస్ ఇంకా సిద్ధంగా లేదు.');
    if (error.code === 'P0001') return sayBi(
      `Not saved: ${error.message}\n\nReply NO to cancel, or correct this in the dashboard and reply YES again.`,
      `సేవ్ కాలేదు: ${databaseMessageInTelugu(error.message)}\n\nవద్దంటే "వద్దు" అని పంపండి. లేదా డాష్‌బోర్డ్‌లో సరిచేసి మళ్ళీ "అవును" అని పంపండి.`
    );
    throw error;
  }
  const done = data as { new: number; wages: number; paid: number } | null;
  if (!done) return sayBi('This was already saved.', 'ఇది ఇప్పటికే సేవ్ అయింది.');
  const all = joinBi([
    { en: 'Saved.', te: 'సేవ్ అయింది.' },
    done.new > 0 && { en: `New workers: ${done.new}.`, te: `కొత్త వర్కర్లు: ${done.new}.` },
    done.wages > 0 && { en: `Wages changed: ${done.wages}.`, te: `కూలి మారినవారు: ${done.wages}.` },
    done.paid > 0 && {
      en: `Pay for ${monthIn('en', draft.month!)}: ${done.paid} workers. To check it, approve it and mark it as paid, open Payroll in the dashboard.`,
      te: `${monthIn('te', draft.month!)} జీతం: ${done.paid} మంది. చూసి అప్రూవ్ చేయడానికి, ఇచ్చినట్టు రాయడానికి డాష్‌బోర్డ్‌లో Payroll తెరవండి.`,
    },
  ])!;
  return say(biReply(all));
}

async function respond(admin: Admin, org: string, msg: BotMessage): Promise<BotReply> {
  const { data: row, error } = await admin.from('bot_drafts').select('id, payload, updated_at').eq('chat_id', msg.chatId).eq('status', 'pending').maybeSingle();
  if (error) throw error;
  let stored = row as { id: string; payload: Json; updated_at: string } | null;
  const close = async (id: string) => {
    const r = await admin.from('bot_drafts').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'pending');
    if (r.error) throw r.error;
  };
  let expired = false;
  if (stored && Date.now() - new Date(stored.updated_at).getTime() > DRAFT_HOURS * 3_600_000) {
    await close(stored.id);
    stored = null;
    expired = true;
  }

  if (msg.file) return respondToFile(admin, org, msg, stored);
  if (stored && (stored.payload as any).kind === 'salary') return respondToSalary(admin, org, msg, stored);

  const pending = stored ? (stored.payload as unknown as Draft) : null;
  const dates = new Set([resolveDate(msg.extraction?.date ?? null, todayInIndia()).date, ...(pending?.entries.map((e) => e.entry_date) ?? [])]);
  const ctx = await loadContext(admin, org, [...dates]);
  const result = step(msg.text, msg.extraction, pending, ctx);

  switch (result.action) {
    case 'say':
      return say(biReply(result.text));
    case 'help':
      return say(biReply(HELP_TEXT));
    case 'unclear':
      return expired
        ? sayBi('Your earlier message was not confirmed in time, so it was not saved. Please send the details again.', 'మీ ముందు మెసేజ్‌కి సమయానికి "అవును" రాలేదు, కాబట్టి అది సేవ్ కాలేదు. వివరాలు మళ్ళీ పంపండి.')
        : sayBi('Sorry, I did not understand. Please send the worker\'s name and details, or type HELP to see an example.', 'క్షమించండి, అర్థం కాలేదు. వర్కర్ పేరు, వివరాలు పంపండి. ఉదాహరణ చూడాలంటే "సహాయం" అని పంపండి.');
    case 'cancel':
      if (stored) await close(stored.id);
      return stored ? sayBi('Cancelled. Nothing was saved.', 'రద్దు చేశాను. ఏమీ సేవ్ కాలేదు.') : sayBi('There is nothing to cancel.', 'రద్దు చేయడానికి ఏమీ లేదు.');
    case 'question':
      return say(await answerQuestion(admin, org, ctx, result.worker, result.period));
    case 'report':
      return { reply: both(`Here is the report for ${dayIn('en', result.date)}.`, `${dayIn('te', result.date)} రిపోర్ట్ ఇదిగో.`), send_pdf: true, pdf_date: result.date };
    case 'confirm': {
      const draft = stored!.payload as unknown as Draft;
      const { data: count, error: saveError } = await admin.rpc('fn_confirm_bot_draft', { p_draft_id: stored!.id, p_sender_name: msg.senderName });
      if (saveError) {
        // Raised by our own checks (P0001), so the text is meant for people. Everything was rolled back.
        if (saveError.code === 'P0001') return sayBi(
          `Not saved: ${saveError.message}\n\nTell me what to change, or reply NO to cancel.`,
          `సేవ్ కాలేదు: ${databaseMessageInTelugu(saveError.message)}\n\nఏం మార్చాలో పంపండి, వద్దనుకుంటే "వద్దు" అని పంపండి.`
        );
        throw saveError;
      }
      if (!count) return sayBi('This was already saved.', 'ఇది ఇప్పటికే సేవ్ అయింది.');
      const saved = draft.entries.filter((e) => e.mode !== 'delete').map(nameOf);
      const deleted = draft.entries.filter((e) => e.mode === 'delete').map(nameOf);
      const done = joinBi([
        saved.length > 0 && { en: `Saved${saved.length > 1 ? ` ${saved.length} workers` : ''}: ${saved.join(', ')}.`, te: `సేవ్ అయింది${saved.length > 1 ? ` (${saved.length} మంది)` : ''}: ${saved.join(', ')}.` },
        deleted.length > 0 && { en: `Deleted: ${deleted.join(', ')}.`, te: `డిలీట్ అయింది: ${deleted.join(', ')}.` },
      ])!;
      const date = draft.entries[0]!.entry_date;
      const day = await listDailyEntries(admin, org, date);
      const t = sumDays(day);
      return sayBi(
        `${done.en}\n\n${dayIn('en', date)} so far: ${t.workers} worker${t.workers === 1 ? '' : 's'}, ${rs(t.expense)} spent.`,
        `${done.te}\n\n${dayIn('te', date)} ఇప్పటివరకు: వర్కర్లు ${t.workers}, ఖర్చు ${rs(t.expense)}.`
      );
    }
    case 'draft': {
      let { draft, note } = result;
      let existing = await loadExisting(admin, draft);
      // Nothing to delete for that day: say so instead of asking for a YES.
      const empty = draft.entries.filter((e, i) => e.mode === 'delete' && e.employee_id && !existing[i]);
      if (empty.length) {
        note = joinBi([note, ...empty.map((e) => ({
          en: `Nothing is saved for ${nameOf(e)} on ${dayIn('en', e.entry_date)}, so there is nothing to delete.`,
          te: `${nameOf(e)} కి ${dayIn('te', e.entry_date)} న ఏమీ సేవ్ కాలేదు, కాబట్టి డిలీట్ చేయడానికి ఏమీ లేదు.`,
        }))])!;
        draft = resolveDraft({ entries: draft.entries.filter((e) => !empty.includes(e)), ask: null }, ctx);
        if (!draft.entries.length) {
          if (stored) await close(stored.id);
          return say(biReply(note));
        }
        existing = await loadExisting(admin, draft);
      }
      const payload = draft as unknown as Json;
      const saved = stored
        ? await admin.from('bot_drafts').update({ payload, updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending')
        : await admin.from('bot_drafts').insert({ organization_id: org, chat_id: msg.chatId, payload });
      if (saved.error) throw saved.error;
      return say(draftReply(draft, ctx.today, existing, note));
    }
  }
}

export async function handleBotMessage(msg: BotMessage): Promise<BotReply> {
  const admin = createAdminClient();
  const org = await getBotOrganizationId(admin);

  const { data: sender, error: senderError } = await admin.from('bot_senders').select('display_name, is_active').eq('chat_id', msg.chatId).maybeSingle();
  if (senderError) throw senderError;
  if (!(sender as { is_active: boolean } | null)?.is_active) {
    if (!sender) {
      const { count } = await admin.from('bot_senders').select('id', { count: 'exact', head: true }).eq('organization_id', org).eq('is_active', false);
      if ((count ?? 0) < 50) {
        const added = await admin.from('bot_senders').insert({ organization_id: org, chat_id: msg.chatId, display_name: msg.senderName });
        if (added.error && added.error.code !== '23505') throw added.error;
      }
    }
    return sayBi(
      `This bot is private. To use it, ask the dashboard admin to switch you on in Settings > Telegram bot. Your code is ${msg.chatId}.`,
      `ఈ బాట్ ప్రైవేట్. వాడాలంటే, డాష్‌బోర్డ్ అడ్మిన్‌ని Settings > Telegram bot లో మిమ్మల్ని ఆన్ చేయమని అడగండి. మీ కోడ్ ${msg.chatId}.`
    );
  }

  // Claim the message first: Make.com may retry, and a retry must never act twice.
  const claimed = await admin.from('bot_messages').insert({ organization_id: org, chat_id: msg.chatId, message_id: msg.messageId, body: msg.file ? `[file] ${msg.file.name}` : msg.text });
  if (claimed.error) {
    if (claimed.error.code !== '23505') throw claimed.error;
    const { data: earlier } = await admin.from('bot_messages').select('reply').eq('chat_id', msg.chatId).eq('message_id', msg.messageId).single();
    return ((earlier as { reply: Json } | null)?.reply as unknown as BotReply) ?? sayBi('I am still working on your last message. Please wait a moment.', 'మీ చివరి మెసేజ్ మీద ఇంకా పని చేస్తున్నాను. కొంచెం ఆగండి.');
  }

  let reply: BotReply;
  try {
    reply = await respond(admin, org, { ...msg, senderName: (sender as { display_name: string }).display_name });
  } catch (error) {
    console.error('bot message failed', error);
    reply = sayBi('Something went wrong, so I cannot be sure this was saved. Please check the dashboard, or try again in a few minutes.', 'ఏదో సమస్య వచ్చింది, కాబట్టి ఇది సేవ్ అయిందో లేదో ఖచ్చితంగా చెప్పలేను. డాష్‌బోర్డ్‌లో చూడండి, లేదా కొన్ని నిమిషాల తర్వాత మళ్ళీ ప్రయత్నించండి.');
  }
  await admin.from('bot_messages').update({ reply: reply as unknown as Json }).eq('chat_id', msg.chatId).eq('message_id', msg.messageId);
  return reply;
}
