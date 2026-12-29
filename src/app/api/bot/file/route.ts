import { NextResponse } from 'next/server';
import { rejectUnlessBot } from '@/lib/bot/auth';
import { both } from '@/lib/bot/bilingual';
import { handleBotMessage } from '@/lib/bot/handler';

const MAX_FILE = 5_000_000;

/**
 * One file (salary sheet) from Telegram, sent by Make.com as multipart form
 * data: chat_id, message_id, sender_name, caption, file.
 */
export async function POST(req: Request) {
  const denied = rejectUnlessBot(req);
  if (denied) return denied;

  const answer = (chatId: string, reply: string) => NextResponse.json({ ok: true, chat_id: chatId, reply, send_pdf: false, pdf_date: null, pdf_url: null });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_FILE + 100_000) return NextResponse.json({ ok: false, error: 'File too big.' }, { status: 413 });
  let form: FormData;
  try { form = await req.formData(); }
  catch { return NextResponse.json({ ok: false, error: 'The body is not multipart form data.' }, { status: 400 }); }

  const field = (k: string, max: number) => { const v = form.get(k); return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
  const chatId = field('chat_id', 40), messageId = field('message_id', 40);
  const file = form.get('file');
  if (!/^-?\d+$/.test(chatId) || !messageId || !file || typeof file === 'string') {
    return NextResponse.json({ ok: false, error: 'chat_id, message_id and file are required.' }, { status: 400 });
  }
  if (file.size > MAX_FILE) return answer(chatId, both('This file is too big. Please send a file smaller than 5 MB.', 'ఈ ఫైల్ చాలా పెద్దది. 5 MB కంటే చిన్న ఫైల్ పంపండి.'));

  const name = file.name.replace(/[\u0000-\u001f]/g, '').slice(0, 80) || 'file';
  const reply = await handleBotMessage({
    chatId, messageId, text: field('caption', 500), senderName: field('sender_name', 80) || 'Telegram user',
    extraction: null, file: { name, bytes: new Uint8Array(await file.arrayBuffer()) },
  });
  return answer(chatId, reply.reply);
}
