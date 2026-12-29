import { NextResponse } from 'next/server';
import { rejectUnlessBot } from '@/lib/bot/auth';
import { both } from '@/lib/bot/bilingual';
import { parseExtraction } from '@/lib/bot/extraction';
import { handleBotMessage } from '@/lib/bot/handler';

const MAX_BODY = 150_000; // a Telugu letter takes 9 characters in a form field

/**
 * One Telegram message from Make.com. Send either JSON or form fields:
 *   chat_id, message_id, sender_name, text, extracted (the AI step's JSON)
 * Form fields are easier in Make.com, where quotes in a message would
 * otherwise break hand-written JSON.
 */
export async function POST(req: Request) {
  const denied = rejectUnlessBot(req);
  if (denied) return denied;

  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, error: 'Message too long.' }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = (req.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded')
      ? Object.fromEntries(new URLSearchParams(raw))
      : JSON.parse(raw);
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return NextResponse.json({ ok: false, error: 'The body is not valid JSON or form data.' }, { status: 400 });
  }

  const field = (k: string, max: number) => String(body[k] ?? '').trim().slice(0, max);
  const chatId = field('chat_id', 40);
  const messageId = field('message_id', 40);
  const text = field('text', 4000);
  if (!/^-?\d+$/.test(chatId) || !messageId) {
    return NextResponse.json({ ok: false, error: 'chat_id and message_id are required.' }, { status: 400 });
  }

  const reply = text
    ? await handleBotMessage({ chatId, messageId, text, senderName: field('sender_name', 80) || 'Telegram user', extraction: parseExtraction(body.extracted) })
    : { reply: both('Please type the details as text, or send the salary sheet as an Excel or PDF file. I cannot read photos or voice messages yet.', 'దయచేసి వివరాలు టైప్ చేసి పంపండి, లేదా జీతాల షీట్‌ని Excel లేదా PDF ఫైల్‌గా పంపండి. ఫోటోలు, వాయిస్ మెసేజ్‌లు నేను ఇంకా చదవలేను.'), send_pdf: false, pdf_date: null };

  return NextResponse.json({
    ok: true,
    chat_id: chatId,
    ...reply,
    pdf_url: reply.send_pdf ? `${new URL(req.url).origin}/api/bot/daily-pdf?date=${reply.pdf_date}` : null,
  });
}
