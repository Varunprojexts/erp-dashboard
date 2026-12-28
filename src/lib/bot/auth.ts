import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Bot routes are called by Make.com, not by a signed-in user, so the shared
 * secret in BOT_API_SECRET is what protects them. Returns a response to send
 * back when the caller is not allowed, or null when it is.
 */
export function rejectUnlessBot(req: Request): NextResponse | null {
  const secret = process.env.BOT_API_SECRET ?? '';
  if (secret.length < 24) {
    return NextResponse.json({ ok: false, error: 'The bot is not set up: BOT_API_SECRET is missing or too short.' }, { status: 503 });
  }
  const given = req.headers.get('x-bot-secret') ?? '';
  if (!timingSafeEqual(digest(given), digest(secret))) {
    return NextResponse.json({ ok: false, error: 'Wrong or missing x-bot-secret header.' }, { status: 401 });
  }
  return null;
}
