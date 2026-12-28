import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DailyEntryRow, Json } from '@/lib/types/database';
import { formatINR } from '@/lib/calculations/currency';
import { formatDay, shiftDate, todayInIndia } from '@/lib/daily/dates';
import { listDailyEntries, sumDays } from '@/lib/daily/queries';
import { describeDraft, HELP_TEXT, resolveDate, resolveDraft, step, type Context, type Draft, type DraftEntry, type Existing } from './conversation';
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

  const pending = stored ? (stored.payload as unknown as Draft) : null;
  const dates = new Set([resolveDate(msg.extraction?.date ?? null, todayInIndia()).date, ...(pending?.entries.map((e) => e.entry_date) ?? [])]);
  const ctx = await loadContext(admin, org, [...dates]);
  const result = step(msg.text, msg.extraction, pending, ctx);

  switch (result.action) {
    case 'say':
      return say(result.text);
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
      const saved = draft.entries.filter((e) => e.mode !== 'delete').map(nameOf);
      const deleted = draft.entries.filter((e) => e.mode === 'delete').map(nameOf);
      const done = [saved.length && `Saved${saved.length > 1 ? ` ${saved.length} workers` : ''}: ${saved.join(', ')}.`, deleted.length && `Deleted: ${deleted.join(', ')}.`].filter(Boolean).join('\n');
      const day = await listDailyEntries(admin, org, draft.entries[0]!.entry_date);
      const t = sumDays(day);
      return say(`${done}\n\n${formatDay(draft.entries[0]!.entry_date)} so far: ${t.workers} worker${t.workers === 1 ? '' : 's'}, ${rs(t.expense)} spent.`);
    }
    case 'draft': {
      let { draft, note } = result;
      let existing = await loadExisting(admin, draft);
      // Nothing to delete for that day: say so instead of asking for a YES.
      const empty = draft.entries.filter((e, i) => e.mode === 'delete' && e.employee_id && !existing[i]);
      if (empty.length) {
        note = [note, ...empty.map((e) => `Nothing is saved for ${nameOf(e)} on ${formatDay(e.entry_date)}, so there is nothing to delete.`)].filter(Boolean).join('\n');
        draft = resolveDraft({ entries: draft.entries.filter((e) => !empty.includes(e)), ask: null }, ctx);
        if (!draft.entries.length) {
          if (stored) await close(stored.id);
          return say(note);
        }
        existing = await loadExisting(admin, draft);
      }
      const payload = draft as unknown as Json;
      const saved = stored
        ? await admin.from('bot_drafts').update({ payload, updated_at: new Date().toISOString() }).eq('id', stored.id).eq('status', 'pending')
        : await admin.from('bot_drafts').insert({ organization_id: org, chat_id: msg.chatId, payload });
      if (saved.error) throw saved.error;
      return say(describeDraft(draft, ctx.today, existing, note));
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
