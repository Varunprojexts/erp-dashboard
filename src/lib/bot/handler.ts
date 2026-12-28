import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DailyEntryRow, Json } from '@/lib/types/database';
import { formatINR } from '@/lib/calculations/currency';
import { formatDay, shiftDate, todayInIndia } from '@/lib/daily/dates';
import { listDailyEntries, listWorkersWithoutEntry, sumDays } from '@/lib/daily/queries';
import { describeDraft, HELP_TEXT, step, type Context, type Draft, type Existing } from './conversation';
import type { Extraction } from './extraction';
import { matchWorker } from './match';

type Admin = ReturnType<typeof createAdminClient>;

export interface BotReply { reply: string; send_pdf: boolean; pdf_date: string | null }
export interface BotMessage { chatId: string; senderName: string; messageId: string; text: string; extraction: Extraction | null }

const DRAFT_HOURS = 12;
const say = (reply: string): BotReply => ({ reply: reply.slice(0, 4000), send_pdf: false, pdf_date: null }); // Telegram's limit is 4096
const rs = (n: number) => formatINR(n, { decimals: Number.isInteger(n) ? 0 : 2 });

/** This installation serves one company; the bot writes to that one. */
export async function getBotOrganizationId(admin: Admin): Promise<string> {
  const { data, error } = await admin.from('organizations').select('id').order('created_at').limit(1).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

async function loadContext(admin: Admin, org: string): Promise<Context> {
  const [workers, sites] = await Promise.all([
    admin.from('employees').select('id, full_name, employee_code, trade').eq('organization_id', org).is('archived_at', null).order('full_name').limit(1000),
    admin.from('projects').select('id, project_name').eq('organization_id', org).is('archived_at', null)
      .in('status', ['active', 'upcoming', 'on_hold', 'at_risk']).order('project_name').limit(500),
  ]);
  if (workers.error) throw workers.error;
  if (sites.error) throw sites.error;
  return {
    today: todayInIndia(),
    workers: (workers.data as any[]).map((w) => ({ id: w.id, name: w.full_name, code: w.employee_code, trade: w.trade })),
    sites: (sites.data as any[]).map((s) => ({ id: s.id, name: s.project_name })),
  };
}

async function loadExisting(admin: Admin, draft: Draft): Promise<(Existing | null)[]> {
  return Promise.all(draft.entries.map(async (e) => {
    if (!e.employee_id) return null;
    const { data, error } = await admin.from('v_daily_entries').select('*').eq('employee_id', e.employee_id).eq('entry_date', e.entry_date).maybeSingle();
    if (error) throw error;
    const row = data as DailyEntryRow | null;
    return row && {
      expense: Number(row.total_expense), advance: Number(row.advance), transport: Number(row.transport),
      food: Number(row.food), stay: Number(row.stay), other: Number(row.other),
    };
  }));
}

async function answerQuestion(admin: Admin, org: string, ctx: Context, name: string | null, period: Extraction['question_period']): Promise<string> {
  const from = { today: ctx.today, yesterday: shiftDate(ctx.today, -1), week: shiftDate(ctx.today, -6), month: `${ctx.today.slice(0, 7)}-01`, all: null }[period];
  const label = { today: 'today', yesterday: 'yesterday', week: 'in the last 7 days', month: 'this month', all: 'in total' }[period];
  let who = 'all workers';
  let query = admin.from('v_daily_entries').select('*').eq('organization_id', org);
  if (name) {
    const m = matchWorker(name, ctx.workers);
    if (m.kind === 'none') return `I cannot find a worker called ${name}.`;
    if (m.kind === 'ask') return `Which ${name}? Please ask again with the full name:\n${m.items.map((w) => `- ${w.name} (${w.code})`).join('\n')}`;
    who = m.item.name;
    query = query.eq('employee_id', m.item.id);
  }
  if (from) query = query.gte('entry_date', from);
  if (period === 'yesterday') query = query.lte('entry_date', from!);
  const { data, error } = await query.order('entry_date', { ascending: false }).limit(1000);
  if (error) throw error;
  const rows = (data ?? []) as DailyEntryRow[];
  if (!rows.length) return `Nothing is saved for ${who} ${label}.`;
  const t = sumDays(rows);
  const lines = [`${who}, ${label}: ${rs(t.expense)}`, `Transport ${rs(t.transport)}, food ${rs(t.food)}, stay ${rs(t.stay)}, other ${rs(t.other)}`];
  if (t.advance) lines.push(`Advances: ${rs(t.advance)}`);
  if (name) {
    lines.push('', ...rows.slice(0, 7).map((r) => `${formatDay(r.entry_date)}: ${r.site ?? 'no site'}, ${rs(Number(r.total_expense))}`));
    if (rows.length > 7) lines.push(`...and ${rows.length - 7} more days`);
  }
  if (rows.length === 1000) lines.push('(Only the latest 1,000 entries are counted. Please check the dashboard for the full total.)');
  return lines.join('\n');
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

  const ctx = await loadContext(admin, org);
  const result = step(msg.text, msg.extraction, stored ? (stored.payload as unknown as Draft) : null, ctx);

  switch (result.action) {
    case 'help':
      return say(HELP_TEXT);
    case 'unclear':
      return say(expired
        ? 'Your earlier message was not confirmed in time, so it was not saved. Please send the details again.'
        : 'Sorry, I did not understand. Please send the worker\'s name and details, or type HELP to see an example.');
    case 'cancel':
      if (stored) await close(stored.id);
      return say(stored ? 'Cancelled. Nothing was saved.' : 'There is nothing to cancel.');
    case 'question':
      return say(await answerQuestion(admin, org, ctx, result.worker, result.period));
    case 'report':
      return { reply: `Here is the report for ${formatDay(result.date)}.`, send_pdf: true, pdf_date: result.date };
    case 'confirm': {
      const draft = stored!.payload as unknown as Draft;
      const { data: count, error: saveError } = await admin.rpc('fn_confirm_bot_draft', { p_draft_id: stored!.id, p_sender_name: msg.senderName });
      if (saveError) {
        // Raised by our own checks (P0001), so the text is meant for people. Everything was rolled back.
        if (saveError.code === 'P0001') return say(`Not saved: ${saveError.message}\n\nTell me what to change, or reply NO to cancel.`);
        throw saveError;
      }
      if (!count) return say('This was already saved.');
      const names = draft.entries.map((e) => e._label?.replace(/ \(.*/, '') ?? e.new_employee?.full_name ?? e._name);
      const day = await listDailyEntries(admin, org, draft.entries[0]!.entry_date);
      const t = sumDays(day);
      return say(`Saved: ${names.join(', ')}.\n\n${formatDay(draft.entries[0]!.entry_date)} so far: ${t.workers} worker${t.workers === 1 ? '' : 's'}, ${rs(t.expense)} spent.`);
    }
    case 'draft': {
      const payload = result.draft as unknown as Json;
      const saved = stored
        ? await admin.from('bot_drafts').update({ payload, updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending')
        : await admin.from('bot_drafts').insert({ organization_id: org, chat_id: msg.chatId, payload });
      if (saved.error) throw saved.error;
      return say(describeDraft(result.draft, ctx.today, await loadExisting(admin, result.draft), result.note));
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
    return say(`This bot is private. To use it, ask the dashboard admin to switch you on in Settings > Telegram bot. Your code is ${msg.chatId}.`);
  }

  // Claim the message first: Make.com may retry, and a retry must never act twice.
  const claimed = await admin.from('bot_messages').insert({ organization_id: org, chat_id: msg.chatId, message_id: msg.messageId, body: msg.text });
  if (claimed.error) {
    if (claimed.error.code !== '23505') throw claimed.error;
    const { data: earlier } = await admin.from('bot_messages').select('reply').eq('chat_id', msg.chatId).eq('message_id', msg.messageId).single();
    return ((earlier as { reply: Json } | null)?.reply as unknown as BotReply) ?? say('I am still working on your last message. Please wait a moment.');
  }

  let reply: BotReply;
  try {
    reply = await respond(admin, org, { ...msg, senderName: (sender as { display_name: string }).display_name });
  } catch (error) {
    console.error('bot message failed', error);
    reply = say('Something went wrong, so I cannot be sure this was saved. Please check the dashboard, or try again in a few minutes.');
  }
  await admin.from('bot_messages').update({ reply: reply as unknown as Json }).eq('chat_id', msg.chatId).eq('message_id', msg.messageId);
  return reply;
}

export async function eveningSummary(date: string) {
  const admin = createAdminClient();
  const org = await getBotOrganizationId(admin);
  const [rows, missing, senders] = await Promise.all([
    listDailyEntries(admin, org, date),
    listWorkersWithoutEntry(admin, org, date),
    admin.from('bot_senders').select('chat_id, display_name').eq('organization_id', org).eq('is_active', true),
  ]);
  if (senders.error) throw senders.error;
  const t = sumDays(rows);
  const lines = [rows.length ? `${formatDay(date)}: ${t.workers} worker${t.workers === 1 ? '' : 's'}, ${rs(t.expense)} spent${t.advance ? `, ${rs(t.advance)} in advances` : ''}.` : `No entries yet for ${formatDay(date)}.`];
  if (missing.length) lines.push('', `No entry today for: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ` and ${missing.length - 20} more` : ''}. Were they working?`);
  return { text: lines.join('\n'), has_entries: rows.length > 0, missing, chats: (senders.data ?? []) as { chat_id: string; display_name: string }[] };
}
