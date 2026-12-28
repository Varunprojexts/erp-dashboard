import { strToU8, zipSync, type Zippable } from 'fflate';

export type Row = Record<string, unknown>;
export interface Sheet {
  name: string;
  rows: Row[];
}

const MAX_CELL = 32767; // Excel's own limit for one cell
const NAME_COLUMNS = ['full_name', 'project_name', 'company_name', 'display_name', 'name', 'invoice_number', 'quotation_number', 'po_number', 'credit_note_number'];

/** Puts the name next to every id that points at a worker, project, customer and so on. */
export function addNames(sheets: Sheet[]): Sheet[] {
  const names = new Map<string, string>();
  for (const { rows } of sheets) {
    for (const row of rows) {
      const column = NAME_COLUMNS.find((c) => typeof row[c] === 'string' && row[c]);
      if (column && typeof row.id === 'string' && !names.has(row.id)) names.set(row.id, row[column] as string);
    }
  }
  return sheets.map((sheet) => {
    const linked = new Set<string>();
    for (const row of sheet.rows) {
      for (const [column, value] of Object.entries(row)) {
        if (column !== 'id' && column !== 'organization_id' && typeof value === 'string' && names.has(value)) linked.add(column);
      }
    }
    if (linked.size === 0) return sheet;
    return {
      name: sheet.name,
      rows: sheet.rows.map((row) => {
        const out: Row = {};
        for (const [column, value] of Object.entries(row)) {
          if (linked.has(column)) out[`${column} (name)`] = names.get(value as string) ?? null;
          out[column] = value;
        }
        return out;
      }),
    };
  });
}

const escapeXml = (text: string) =>
  text
    // Characters that are not allowed in an Excel file at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function cell(value: unknown, style = ''): string {
  if (value === null || value === undefined || value === '') return '<c/>';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c t="b"><v>${value ? 1 : 0}</v></c>`;
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const kept = text.length > MAX_CELL ? `${text.slice(0, MAX_CELL - 20)} ...(cut short)` : text;
  return `<c t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(kept)}</t></is></c>`;
}

function sheetXml(rows: Row[]): string {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const lines = rows.map((row) => `<row>${columns.map((c) => cell(row[c])).join('')}</row>`);
  const header = `<row>${columns.map((c) => cell(c, ' s="1"')).join('')}</row>`;
  const body = columns.length
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${columns.length}" width="22" customWidth="1"/></cols><sheetData>${header}${lines.join('')}</sheetData>`
    : `<sheetData><row>${cell('Nothing recorded yet')}</row></sheetData>`;
  return `${XML}<worksheet xmlns="${MAIN}">${body}</worksheet>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const SHEET = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** One .xlsx file with one sheet per list. Text is stored as text, so nothing in it can run as a formula. */
export function buildWorkbook(sheets: Sheet[]): Uint8Array {
  const files: Zippable = {
    '[Content_Types].xml': strToU8(
      `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${SHEET}.worksheet+xml"/>`).join('')}</Types>`
    ),
    '_rels/.rels': strToU8(`${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(
      `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `${XML}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`
    ),
    'xl/styles.xml': strToU8(
      `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf fontId="1" applyFont="1" xfId="0"/></cellXfs></styleSheet>`
    ),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s.rows));
  });
  return zipSync(files, { level: 6 });
}
