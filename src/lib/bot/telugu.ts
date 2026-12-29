import { normalize } from './match';

/**
 * Telugu, in Telugu letters or typed with English letters. The AI step turns
 * details into English; the words that save, cancel or delete are read here,
 * so that nothing happens because of a misreading.
 */
const set = (...words: string[]) => new Set(words.map(normalize));

export const TELUGU_YES = set(
  'అవును', 'అవునండి', 'ఔను', 'ఔనండి', 'సరే', 'సరేనండి', 'సరి', 'సరైనది', 'కరెక్ట్', 'ఓకే', 'అలాగే', 'అలాగేనండి', 'యస్', 'ఎస్',
  'సేవ్', 'సేవ్ చేయి', 'సేవ్ చెయ్యి', 'సేవ్ చెయ్', 'సేవ్ చేయండి', 'సేవ్ చెయ్యండి', 'అవును సేవ్ చేయి', 'అవును సేవ్ చేయండి',
  'avunu', 'avnu', 'avunandi', 'aunu', 'sare', 'sarey', 'sari', 'alage', 'alaage',
  'save chey', 'save cheyi', 'save cheyyi', 'save cheyandi', 'save cheyyandi'
);
export const TELUGU_NO = set(
  'వద్దు', 'వద్దండి', 'ఒద్దు', 'కాదు', 'కాదండి', 'లేదు', 'లేదండి', 'నో', 'రద్దు', 'రద్దు చేయి', 'రద్దు చేయండి',
  'క్యాన్సిల్', 'క్యాన్సల్', 'క్యాన్సిల్ చేయి', 'క్యాన్సిల్ చేయండి', 'ఆపు', 'ఆపండి',
  'vaddu', 'vadhu', 'vaddhu', 'oddu', 'vaddandi', 'kadu', 'kaadu', 'ledu', 'raddu', 'cancel chey', 'cancel cheyi', 'cancel cheyyi', 'cancel cheyandi'
);
export const TELUGU_HELP = set('నమస్తే', 'నమస్కారం', 'నమస్కారమండి', 'హాయ్', 'హలో', 'సహాయం', 'హెల్ప్', 'namaskaram', 'sahayam');

export const hasTelugu = (s: string) => /[\u0c00-\u0c7f]/.test(s);

/** ౫౦౦ -> 500 */
export const plainDigits = (s: string) => s.replace(/[\u0c66-\u0c6f]/g, (d) => String(d.charCodeAt(0) - 0x0c66));

export const isNewWord = (s: string) => { const t = ` ${normalize(s)} `; return / (new|kotha|kottha) /.test(t) || t.includes(` ${normalize('కొత్త')}`); };

const EVERYONE = new RegExp(`^(andari\\w*|andaru|andharu|andhari\\w*|${normalize('అంద')}.*)$`);
export const saysEveryone = (s: string) => normalize(s).split(' ').some((w) => EVERYONE.test(w));
export const withoutEveryone = (s: string) => normalize(s).split(' ').filter((w) => !EVERYONE.test(w)).join(' ');

const starts = (words: string[], ...beginnings: string[]) => beginnings.map(normalize).some((b) => words.some((w) => w.startsWith(b)));
const is = (words: string[], ...exact: string[]) => exact.map(normalize).some((e) => words.includes(e));

/**
 * "రవి ఎంట్రీ తీసేయి", "Ravi ninna entry delete cheyyi": in Telugu the verb comes last.
 * day: null when no day was said, 'other' for a day only the AI can read.
 */
export function teluguDelete(text: string): { day: 'today' | 'yesterday' | 'other' | null } | null {
  const words = normalize(text).split(' ');
  const last = words.slice(-1), end = words.slice(-2);
  const asked =
    starts(last, 'తీసేయ', 'తీసెయ', 'తీసివేయ', 'తొలగించ', 'teesey', 'tisey', 'teesiv', 'tolagin') ||
    is(last, 'డిలీట్') ||
    (is(end.slice(0, 1), 'డిలీట్', 'delete', 'remove') && starts(last, 'చేయ', 'చెయ', 'chey', 'chei'));
  if (!asked) return null;
  // Only an amount or one detail: that is a change, not a deletion.
  if (
    starts(words, 'ఆహార', 'భోజన', 'ఫుడ్', 'తిండి', 'టిఫిన్', 'ట్రాన్స్', 'ప్రయాణ', 'రవాణా', 'రూమ్', 'అడ్వాన్స్', 'డబ్బు', 'ఖర్చు', 'సైట్', 'జీతం', 'కూలి', 'ఫోన్', 'నంబర్', 'నోట్',
      'food', 'meal', 'transport', 'travel', 'room', 'advance', 'money', 'amount', 'expense', 'phone', 'number', 'note', 'address', 'wage', 'bhojan', 'tindi', 'tiffin', 'dabbu', 'karchu', 'kharchu', 'jeetam', 'jitam', 'prayan') ||
    is(words, 'బస', 'గది', 'stay', 'other', 'site', 'job', 'kooli', 'koolie')
  ) return null;
  const joined = words.join(' ');
  if (starts(words, 'నిన్న', 'ninna') || is(words, 'yesterday')) return { day: starts(words, 'మొన్న', 'monna') ? 'other' : 'yesterday' };
  if (/\d/.test(joined) || starts(words, 'మొన్న', 'monna', 'వారం', 'గత', 'పోయిన', 'సోమ', 'మంగళ', 'బుధ', 'గురువార', 'శుక్ర', 'శని', 'ఆదివార', 'somavar', 'mangalavar', 'budhavar', 'guruvar', 'sukravar', 'shukravar', 'sanivar', 'shanivar', 'adivar', 'aadivar')) return { day: 'other' };
  if (starts(words, 'ఈరోజు', 'నేడు', 'ఇవాళ', 'ivala', 'eeroju', 'iroju') || is(words, 'today') || joined.includes(normalize('ఈ రోజు')) || /\b(ee|i) roju/.test(joined)) return { day: 'today' };
  return { day: null };
}
