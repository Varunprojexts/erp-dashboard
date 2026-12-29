import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFObject } from 'pdf-lib';
import { hasLetters, SheetError, toNumber, type Line, type RawTable } from './lines';

/**
 * Reads the table in a PDF made by Excel (Save as PDF, or Print to PDF) from
 * the position of its text, so no AI has to see the file. A scan or photo has
 * no text and is refused.
 */
interface Item { x0: number; x1: number; y: number; size: number; text: string }
interface Font { wide: boolean; unicode: Map<number, string> | null; width: (code: number) => number }
type Matrix = [number, number, number, number, number, number];

const latin1 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];
const hexText = (h: string) => { let s = ''; for (let i = 0; i + 4 <= h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };

function readUnicode(map: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const block of map.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1]!.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>/gi)) out.set(parseInt(m[1]!, 16), hexText(m[2]!));
  }
  for (const block of map.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1]!.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<([\da-f]+)>|\[([^\]]*)\])/gi)) {
      const from = parseInt(m[1]!, 16), to = Math.min(parseInt(m[2]!, 16), from + 65535);
      const list = m[4]?.match(/[\da-f]+/gi);
      const first = m[3] ? hexText(m[3]) : '';
      for (let c = from; c <= to; c++) {
        const text = list ? hexText(list[c - from] ?? '') : first.slice(0, -1) + String.fromCharCode(first.charCodeAt(first.length - 1) + c - from);
        if (text) out.set(c, text);
      }
    }
  }
  return out;
}

function readFont(doc: PDFDocument, ref: PDFObject): Font {
  const dict = doc.context.lookup(ref) as PDFDict;
  const get = (d: PDFDict, key: string) => d.lookup(PDFName.of(key));
  const numbers = (a: unknown) => (a instanceof PDFArray ? a.asArray().map((n) => { const v = doc.context.lookup(n); return v instanceof PDFNumber ? v.asNumber() : 0; }) : []);
  const map = get(dict, 'ToUnicode');
  const unicode = map instanceof PDFRawStream ? readUnicode(latin1(decodePDFRawStream(map).decode())) : null;
  if (get(dict, 'Subtype')?.toString() !== '/Type0') {
    const first = get(dict, 'FirstChar');
    const start = first instanceof PDFNumber ? first.asNumber() : 0;
    const widths = numbers(get(dict, 'Widths'));
    return { wide: false, unicode, width: (c) => widths[c - start] ?? 500 };
  }
  const child = (get(dict, 'DescendantFonts') as PDFArray).lookup(0) as PDFDict;
  const fallback = get(child, 'DW');
  const other = fallback instanceof PDFNumber ? fallback.asNumber() : 1000;
  const widths = new Map<number, number>();
  const w = get(child, 'W');
  if (w instanceof PDFArray) {
    const all = w.asArray().map((o) => doc.context.lookup(o));
    for (let i = 0; i < all.length;) {
      const from = (all[i] as PDFNumber).asNumber(), next = all[i + 1];
      if (next instanceof PDFArray) { numbers(next).forEach((v, k) => widths.set(from + k, v)); i += 2; continue; }
      const to = Math.min((next as PDFNumber).asNumber(), from + 65535), v = (all[i + 2] as PDFNumber).asNumber();
      for (let c = from; c <= to; c++) widths.set(c, v);
      i += 3;
    }
  }
  return { wide: true, unicode, width: (c) => widths.get(c) ?? other };
}

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const TOKEN = /%[^\r\n]*|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<<|>>|<[\da-fA-F\s]*>|\[|\]|\/[^\s()<>[\]{}/%]*|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+[01]?\*?/g;

function codes(token: string, wide: boolean): number[] {
  let s: string;
  if (token[0] === '<') {
    const h = token.replace(/[<>\s]/g, '');
    s = '';
    for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2).padEnd(2, '0'), 16));
  } else {
    s = token.slice(1, -1).replace(/\\(\d{1,3}|\r\n|[\s\S])/g, (_, e: string) => (/^\d/.test(e) ? String.fromCharCode(parseInt(e, 8) & 255) : /^[\r\n]/.test(e) ? '' : ESCAPES[e] ?? e));
  }
  const out: number[] = [];
  if (wide) for (let i = 0; i + 1 < s.length; i += 2) out.push(s.charCodeAt(i) * 256 + s.charCodeAt(i + 1));
  else for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  return out;
}

function readItems(content: string, fonts: Map<string, Font>): Item[] {
  const items: Item[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0], tm: Matrix = [1, 0, 0, 1, 0, 0], line: Matrix = tm;
  let font: Font | undefined, size = 0, leading = 0, charSpace = 0, wordSpace = 0, scale = 1;
  const saved: Matrix[] = [];
  let args: string[] = [];
  const num = (fromEnd: number) => Number(args[args.length - fromEnd] ?? 0);
  const move = (x: number, y: number) => { line = times([1, 0, 0, 1, x, y], line); tm = line; };
  const show = (tokens: string[]) => {
    if (!font) return;
    let text = '', dx = 0;
    const flush = () => {
      const a = times(tm, ctm);
      tm = times([1, 0, 0, 1, dx, 0], tm);
      const b = times(tm, ctm);
      // Only text that runs left to right.
      if (text.trim() && Math.abs(b[5] - a[5]) < 0.5 && b[4] > a[4]) items.push({ x0: a[4], x1: b[4], y: a[5], size: size * Math.hypot(a[2], a[3]), text });
      text = ''; dx = 0;
    };
    for (const t of tokens) {
      if (t[0] !== '<' && t[0] !== '(') {
        // A jump inside one piece of text can lead to the next cell.
        const jump = -(Number(t) / 1000) * size * scale;
        if (jump > 0.3 * size) flush();
        dx += jump;
        if (jump > 0.3 * size) flush();
        continue;
      }
      for (const c of codes(t, font.wide)) {
        const ch = font.unicode?.get(c) ?? (font.wide ? '' : String.fromCharCode(c));
        text += ch;
        dx += ((font.width(c) / 1000) * size + charSpace + (ch === ' ' ? wordSpace : 0)) * scale;
      }
    }
    flush();
  };
  for (const [t] of content.matchAll(TOKEN)) {
    if (t[0] === '%') continue;
    if (!/^[A-Za-z'"*]/.test(t)) { args.push(t); continue; }
    switch (t) {
      case 'q': saved.push(ctm); break;
      case 'Q': ctm = saved.pop() ?? ctm; break;
      case 'cm': ctm = times([num(6), num(5), num(4), num(3), num(2), num(1)], ctm); break;
      case 'BT': tm = line = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': font = fonts.get(args[args.length - 2] ?? ''); size = num(1); break;
      case 'Tm': tm = line = [num(6), num(5), num(4), num(3), num(2), num(1)]; break;
      case 'Td': move(num(2), num(1)); break;
      case 'TD': leading = -num(1); move(num(2), num(1)); break;
      case 'T*': move(0, -leading); break;
      case 'TL': leading = num(1); break;
      case 'Tc': charSpace = num(1); break;
      case 'Tw': wordSpace = num(1); break;
      case 'Tz': scale = num(1) / 100; break;
      case 'Tj': show(args.slice(-1)); break;
      case 'TJ': show(args.slice(args.lastIndexOf('[') + 1).filter((a) => a !== ']')); break;
      case "'": case '"': move(0, -leading); show(args.slice(-1)); break;
    }
    args = [];
  }
  return items;
}

/** parts: the pieces it was written in, for headings that touch the next column's. */
interface Joined extends Item { parts: Item[] }

/** Text at the same height, with pieces of the same cell joined. */
function toLines(items: Item[]): Joined[][] {
  const lines: Item[][] = [];
  for (const it of [...items].sort((a, b) => b.y - a.y)) {
    const last = lines[lines.length - 1];
    if (last && last[0]!.y - it.y < 0.45 * it.size) last.push(it);
    else lines.push([it]);
  }
  return lines.map((l) => {
    const out: Joined[] = [];
    for (const it of l.sort((a, b) => a.x0 - b.x0)) {
      const p = out[out.length - 1];
      const gap = p ? it.x0 - p.x1 : Infinity;
      if (p && gap < 0.35 * it.size) { p.text += (gap > 0.12 * it.size ? ' ' : '') + it.text; p.x1 = Math.max(p.x1, it.x1); p.parts.push(it); }
      else out.push({ ...it, parts: [it] });
    }
    return out;
  });
}

const isRow = (l: Item[]) => l.some((c) => hasLetters(c.text)) && l.filter((c) => toNumber(c.text.trim()) !== null).length >= 2;

export async function readPdf(bytes: Uint8Array): Promise<RawTable[]> {
  let doc: PDFDocument;
  try { doc = await PDFDocument.load(bytes, { updateMetadata: false }); doc.getPageCount(); }
  catch { throw new SheetError('I cannot open this PDF. It may have a password. Please send the Excel file instead.', 'ఈ PDF తెరవడం కుదరలేదు. దానికి పాస్‌వర్డ్ ఉండవచ్చు. దయచేసి Excel ఫైల్ పంపండి.'); }
  if (doc.getPageCount() > 40) throw new SheetError('This PDF has more than 40 pages. Please send only the salary sheet.', 'ఈ PDF లో 40 కంటే ఎక్కువ పేజీలు ఉన్నాయి. జీతాల షీట్ మాత్రమే పంపండి.');
  const cache = new Map<PDFObject, Font>();
  const pages: Joined[][][] = [];
  let any = false;
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const parts = contents instanceof PDFArray ? contents.asArray().map((o) => doc.context.lookup(o)) : [contents];
    const content = parts.map((p) => (p instanceof PDFRawStream ? latin1(decodePDFRawStream(p).decode()) : '')).join('\n');
    const fonts = new Map<string, Font>();
    const dict = page.node.Resources()?.lookup(PDFName.of('Font'));
    if (dict instanceof PDFDict) {
      for (const [name, ref] of dict.entries()) {
        if (!cache.has(ref)) cache.set(ref, readFont(doc, ref));
        fonts.set(name.toString(), cache.get(ref)!);
      }
    }
    const lines = toLines(readItems(content, fonts));
    any ||= lines.length > 0;
    // Pages without names (the right-hand part of a wide sheet) cannot be tied to a worker.
    if (lines.some(isRow)) pages.push(lines);
  }
  if (!any) throw new SheetError('This PDF is a picture, so I cannot read its text. Please send the Excel file instead.', 'ఈ PDF ఒక ఫోటో లాంటిది, అందులో అక్షరాలు చదవలేను. దయచేసి Excel ఫైల్ పంపండి.');

  // Columns: where the text of the rows lies, on all pages together.
  const spans: { x0: number; x1: number }[] = [];
  for (const c of pages.flat().filter(isRow).flat().sort((a, b) => a.x0 - b.x0)) {
    const p = spans[spans.length - 1];
    if (p && c.x0 <= p.x1) p.x1 = Math.max(p.x1, c.x1);
    else spans.push({ x0: c.x0, x1: c.x1 });
  }
  const place = (c: Item): { from: number; to: number } | null => {
    const hit = spans.flatMap((s, i) => (c.x0 < s.x1 && c.x1 > s.x0 ? [i] : []));
    return hit.length ? { from: hit[0]!, to: hit[hit.length - 1]! } : null;
  };
  const lines: Line[] = pages.flat().map((l) => l.flatMap((c) => {
    const at = place(c);
    const pieces = at && at.from !== at.to ? c.parts : [c];
    return pieces.flatMap((p) => { const to = place(p); return to ? [{ ...to, text: p.text.replace(/\s+/g, ' ').trim() }] : []; });
  }));
  return [{ name: '', lines }];
}
