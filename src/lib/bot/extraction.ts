import { z } from 'zod';

/**
 * What the AI step in Make.com sends for one message. It is only a reading of
 * the text: nothing here is trusted. Names and sites are matched against the
 * database, and nothing is saved until the sender replies YES.
 */
const text = (max: number) =>
  z.preprocess((v) => {
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    const s = String(v).replace(/\s+/g, ' ').trim().slice(0, max);
    return s === '' || /^(null|none|n\/a|unknown|not mentioned)$/i.test(s) ? null : s;
  }, z.string().nullable());

const number = (min: number, max: number) =>
  z.preprocess((v) => {
    if (typeof v === 'string') v = v.replace(/[₹,\s]|rs\.?|rupees|inr/gi, '');
    if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null;
  }, z.number().nullable());

/** For one message. More would not fit in one Telegram reply. */
export const MAX_WORKERS = 30;

const workerSchema = z.object({
  name: text(80),
  is_new: z.preprocess((v) => v === true || v === 'true', z.boolean()),
  phone: text(20),
  address: text(200),
  coming_from: text(80),
  job: text(80),
  site: text(120),
  days: z.preprocess((v) => { const n = Math.round(Number(v)); return n >= 1 && n <= 365 ? n : null; }, z.number().nullable()),
  stay_details: text(120),
  notes: text(300),
  transport: number(0, 1_000_000),
  food: number(0, 1_000_000),
  stay: number(0, 1_000_000),
  other: number(0, 1_000_000),
  advance: number(0, 1_000_000),
  daily_wage: number(1, 100_000),
});

export const extractionSchema = z.object({
  intent: z.preprocess(
    (v) => (typeof v === 'string' ? v.toLowerCase().trim() : v),
    z.enum(['entry', 'correct', 'confirm', 'cancel', 'question', 'report', 'help', 'delete']).catch('entry')
  ),
  date: text(20),
  question_worker: text(80),
  question_period: z.preprocess((v) => (typeof v === 'string' ? v.toLowerCase().trim() : v), z.enum(['today', 'yesterday', 'week', 'month', 'all']).catch('today')),
  workers: z.preprocess((v) => (Array.isArray(v) ? v.slice(0, MAX_WORKERS) : []), z.array(z.preprocess((v) => v ?? {}, workerSchema))),
});

export type Extraction = z.infer<typeof extractionSchema>;
export type ExtractedWorker = Extraction['workers'][number];

/** Accepts an object, a JSON string, or JSON wrapped in ``` fences or chatter, which AI steps often return. */
export function parseExtraction(raw: unknown): Extraction | null {
  let value = raw;
  if (typeof value === 'string') {
    const start = value.indexOf('{');
    const end = value.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { value = JSON.parse(value.slice(start, end + 1)); } catch { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  const parsed = extractionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
