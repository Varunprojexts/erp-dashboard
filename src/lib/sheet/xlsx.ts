import { strFromU8, unzipSync } from 'fflate';
import { SheetError, type Line, type RawTable } from './lines';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] ?? all);
const texts = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1]!)).join('');
const attr = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

function column(ref: string): number {
  let n = 0;
  for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; }
  return n - 1;
}

/** Which cell styles show a number as a date. */
function dateStyles(xml: string): Set<number> {
  const custom = new Set([...xml.matchAll(/<numFmt\s([^>]*)>/g)]
    .filter((m) => /[ymd]/i.test(unescape(attr(m[1]!, 'formatCode') ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')))
    .map((m) => Number(attr(m[1]!, 'numFmtId'))));
  const xfs = xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] ?? '';
  return new Set([...xfs.matchAll(/<xf\s([^>]*)>/g)].flatMap((m, i) => {
    const id = Number(attr(m[1]!, 'numFmtId') ?? 0);
    return (id >= 14 && id <= 17) || id === 22 || custom.has(id) ? [i] : [];
  }));
}
const fromSerial = (n: number, from1904: boolean) => new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (from1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10);

export function readXlsx(bytes: Uint8Array): RawTable[] {
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^xl\/(workbook|sharedStrings|styles)\.xml$|^xl\/_rels\/workbook\.xml\.rels$|^xl\/worksheets\/[^/]+\.xml$/i.test(f.name)) return false;
        size += f.originalSize;
        if (size > 25_000_000) throw new Error('too big');
        return true;
      },
    });
  } catch {
    throw new SheetError('I cannot open this Excel file. It may have a password or be too big.', 'ఈ Excel ఫైల్ తెరవడం కుదరలేదు. దానికి పాస్‌వర్డ్ ఉండవచ్చు, లేదా చాలా పెద్దది కావచ్చు.');
  }
  const read = (name: string) => (files[name] ? strFromU8(files[name]) : '');
  const book = read('xl/workbook.xml');
  if (!book) throw new SheetError('This is not an Excel file I can read. In Excel, choose Save As and pick "Excel Workbook (.xlsx)".', 'ఇది నేను చదవగల Excel ఫైల్ కాదు. Excel లో Save As నొక్కి "Excel Workbook (.xlsx)" ఎంచుకోండి.');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g)].map((m) => texts(m[1] ?? ''));
  const dates = dateStyles(read('xl/styles.xml'));
  const from1904 = /date1904="(1|true)"/.test(book);
  const targets = new Map([...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [attr(m[1]!, 'Id'), attr(m[1]!, 'Target') ?? '']));

  return [...book.matchAll(/<sheet\s([^>]*)>/g)].flatMap((m) => {
    if (/hidden/i.test(attr(m[1]!, 'state') ?? '')) return [];
    const target = targets.get(attr(m[1]!, 'r:id')) ?? '';
    const xml = read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const merged = new Map<string, number>();
    for (const r of xml.matchAll(/<mergeCell\s[^>]*ref="([A-Z]+\d+):([A-Z]+)\d+"/g)) merged.set(r[1]!, column(r[2]!));
    const lines: Line[] = [];
    for (const row of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const line: Line = [];
      for (const c of row[1]!.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1]!, 'r') ?? '', type = attr(c[1]!, 't'), body = c[2] ?? '';
        const value = unescape(body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? '');
        let text = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? texts(body) : value;
        if (type === 'e' || !text.trim()) continue;
        if ((!type || type === 'n') && Number.isFinite(Number(value))) {
          text = dates.has(Number(attr(c[1]!, 's') ?? 0)) && Number(value) > 366 ? fromSerial(Number(value), from1904) : String(Math.round(Number(value) * 100) / 100);
        }
        const from = column(ref);
        line.push({ from, to: merged.get(ref) ?? from, text: text.replace(/\s+/g, ' ').trim() });
      }
      if (line.length) lines.push(line);
    }
    return [{ name: unescape(attr(m[1]!, 'name') ?? ''), lines }];
  });
}
