import { formatDay } from '@/lib/daily/dates';

/** Every reply is written twice: English first, the same in Telugu under it. */
export interface Bi { en: string; te: string }
export type Lang = keyof Bi;

export const MAX_REPLY = 4000; // Telegram's limit is 4096
const LINE = '\n\n——————\n\n';

/** English always stays whole. The first Telugu text that fits goes under it. */
export function both(en: string, ...te: string[]): string {
  const fits = te.find((t) => t && en.length + LINE.length + t.length <= MAX_REPLY);
  return fits ? en + LINE + fits : en.slice(0, MAX_REPLY);
}

export const joinBi = (parts: (Bi | undefined | null | false | '')[], by = '\n'): Bi | undefined => {
  const real = parts.filter((p): p is Bi => Boolean(p));
  return real.length ? { en: real.map((p) => p.en).join(by), te: real.map((p) => p.te).join(by) } : undefined;
};

const MONTHS = ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'];

export function dayIn(lang: Lang, date: string): string {
  if (lang === 'en') return formatDay(date);
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}

const MONEY_TE: Record<string, string> = { transport: 'రవాణా', travel: 'రవాణా', food: 'భోజనం', stay: 'బస', accommodation: 'బస', other: 'ఇతర ఖర్చు', advance: 'అడ్వాన్స్' };

/** The database's own messages (0021, 0022) in Telugu. */
export function databaseMessageInTelugu(message: string): string {
  let m = message.match(/^The (\w+) amount for (.+) is already approved/);
  if (m) return `${m[2]}: ${MONEY_TE[m[1]!] ?? m[1]} మొత్తం ఇప్పటికే అప్రూవ్ అయింది. ముందు డాష్‌బోర్డ్‌లో Expenses లో దాన్ని రివర్స్ చేయండి.`;
  m = message.match(/^The (\w+) amount does not look right/);
  if (m) return `${MONEY_TE[m[1]!] ?? m[1]} మొత్తం సరిగ్గా ఉన్నట్టు లేదు.`;
  m = message.match(/^Part of th(?:e|is) advance for (.+) has already been recovered/);
  if (m) return `${m[1]}: ఈ అడ్వాన్స్‌లో కొంత ఇప్పటికే కూలి నుంచి కట్ అయింది, కాబట్టి ఇక్కడ మార్చడం కుదరదు.`;
  m = message.match(/^Wages for (.+) for this day are already locked/);
  if (m) return `${m[1]}: ఈ తేదీ కూలి లెక్క ఇప్పటికే పూర్తయింది, కాబట్టి ఈ ఎంట్రీని డిలీట్ చేయడం కుదరదు.`;
  if (/future date/.test(message)) return 'రాబోయే తేదీకి ఎంట్రీ సేవ్ చేయడం కుదరదు.';
  if (/^Worker not found/.test(message)) return 'ఈ వర్కర్ దొరకలేదు.';
  if (/^Site not found/.test(message)) return 'ఈ సైట్ దొరకలేదు.';
  if (/^This entry was not found/.test(message)) return 'ఈ ఎంట్రీ దొరకలేదు. ఇప్పటికే డిలీట్ అయి ఉండవచ్చు.';
  return 'కారణం పైన ఇంగ్లీష్‌లో ఉంది.';
}
