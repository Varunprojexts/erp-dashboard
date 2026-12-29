export interface Named { id: string; name: string }
export type Match<T> = { kind: 'one'; item: T } | { kind: 'ask'; items: T[] } | { kind: 'none' };

export function normalize(s: string): string {
  // \p{M} keeps the vowel signs of Indian scripts, which are part of the word.
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200d]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/** The same for spellings that sound the same: Lakshmi/Laxmi, Sreenu/Srinu, Prasad/Prasadh. */
export function sound(s: string): string {
  return normalize(s).replace(/x/g, 'ks').replace(/ph/g, 'f').replace(/([stdbgk])h/g, '$1').replace(/w/g, 'v').replace(/ee|y/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1');
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}
const similar = (a: string, b: string) => a[0] === b[0] && Math.min(a.length, b.length) >= 4 && distance(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : 1);

/**
 * Exact full name wins. Otherwise a single worker whose name starts with what
 * was typed ("Kumar" -> "Kumar Reddy") is taken; the preview shows the full
 * name so a wrong guess is visible. Anything looser is only ever a question.
 */
export function matchWorker<T extends Named>(query: string, workers: T[]): Match<T> {
  const q = normalize(query);
  if (!q) return { kind: 'none' };
  const list = workers.map((w) => ({ w, n: normalize(w.name) }));
  const exact = list.filter((x) => x.n === q);
  if (exact.length === 1) return { kind: 'one', item: exact[0]!.w };
  if (exact.length > 1) return { kind: 'ask', items: exact.map((x) => x.w) };

  const words = q.split(' ');
  const starts = list.filter((x) => x.n.startsWith(`${q} `));
  const related = list.filter((x) => {
    const n = x.n.split(' ');
    return words.every((w) => n.some((p) => p === w || similar(p, w) || sound(p) === sound(w))) || (words.length > n.length && n.every((p) => words.includes(p)));
  });
  if (starts.length === 1 && related.length === 1) return { kind: 'one', item: starts[0]!.w };
  return related.length ? { kind: 'ask', items: related.slice(0, 8).map((x) => x.w) } : { kind: 'none' };
}

const SITE_NOISE = new Set(['site', 'project', 'the', 'at', 'company', 'office', 'building', 'work']);

export function matchSite<T extends Named>(query: string, sites: T[]): Match<T> {
  const words = (s: string) => { const all = normalize(s).replace(/\bdata cent(er|re)\b|\bdatacentre\b/g, 'datacenter').split(' ').filter(Boolean); const kept = all.filter((w) => !SITE_NOISE.has(w)); return kept.length ? kept : all; };
  const q = words(query);
  if (!q.length) return { kind: 'none' };
  const list = sites.map((s) => ({ s, w: words(s.name) }));
  const exact = list.filter((x) => x.w.join(' ') === q.join(' '));
  if (exact.length === 1) return { kind: 'one', item: exact[0]!.s };
  const all = list.filter((x) => q.every((w) => x.w.includes(w)));
  const loose = list.filter((x) => q.some((w) => x.w.some((p) => (p === w && w.length > 2) || similar(p, w))));
  if (all.length === 1) return { kind: 'one', item: all[0]!.s };
  const options = all.length ? all : loose;
  return options.length ? { kind: 'ask', items: options.slice(0, 8).map((x) => x.s) } : { kind: 'none' };
}
