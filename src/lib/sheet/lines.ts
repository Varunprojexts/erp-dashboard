/** One line of a table. from/to are column numbers, both included; they differ for merged cells. */
export interface Cell { from: number; to: number; text: string }
export type Line = Cell[];
/** A sheet of a workbook, or the whole of a PDF. */
export interface RawTable { name: string; lines: Line[] }

/** The text is written for people. */
export class SheetError extends Error {
  constructor(readonly en: string, readonly te: string) { super(en); }
}

export function toNumber(text: string): number | null {
  const s = text.replace(/₹|\brs\.?|,|\s/gi, '');
  if (/^[-–—]$/.test(s)) return 0;
  return /^-?\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null;
}
export const hasLetters = (s: string) => /\p{L}{2}/u.test(s);
