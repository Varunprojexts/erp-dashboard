/** "Download all data". Run with `npx tsx tests/backup.test.ts`. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BACKUP_TABLES, NOT_IN_BACKUP } from '../src/lib/backup/tables';
import { collectAll } from '../src/lib/backup/collect';
import { addNames, buildWorkbook } from '../src/lib/backup/workbook';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) { await fn(); passed++; console.log(`ok  ${name}`); }

/** Stand-in for Supabase that never returns more than `cap` rows at once. */
function fake(cap: number, sizes: Record<string, number>, broken?: string) {
  return {
    from: (table: string) => {
      const all = Array.from({ length: sizes[table] ?? 1 }, (_, i) => ({ id: String(i).padStart(6, '0'), organization_id: String(i).padStart(6, '0') }));
      let after = '';
      let counted = false;
      const q = {
        select: (_: string, o?: object) => { counted = Boolean(o); return q; },
        order: () => q,
        limit: () => q,
        gt: (_: string, v: string) => { after = v; return q; },
        then: (done: (v: unknown) => void) =>
          done(table === broken ? { data: null, error: { message: 'no access' }, count: null } : { data: all.filter((r) => r.id > after).slice(0, cap), error: null, count: counted ? all.length : null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

async function main() {
  await test('every table in the database is in the download or left out on purpose', () => {
    const sql = fs.readdirSync('supabase/migrations').map((f) => fs.readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
    const tables = [...sql.matchAll(/^\s*create table (?:if not exists )?(?:public\.)?(\w+)/gim)].map((m) => m[1]!);
    assert.ok(tables.length > 50);
    const listed = new Set([...BACKUP_TABLES.map((t) => t.table), ...NOT_IN_BACKUP]);
    assert.deepEqual(tables.filter((t) => !listed.has(t)), []);
  });
  await test('sheet names are valid and different', () => {
    const labels = BACKUP_TABLES.map((t) => t.label.toLowerCase());
    assert.equal(new Set([...labels, 'summary']).size, labels.length + 1);
    for (const l of labels) assert.ok(l.length <= 31 && !/[[\]:*?/\\]/.test(l), l);
  });
  await test('long lists arrive whole, also when the server sends fewer rows than asked', async () => {
    for (const cap of [1000, 400]) {
      const sheets = await collectAll(fake(cap, { expenses: 2500, attendance: 1000, leads: 0 }), () => undefined);
      const size = (n: string) => new Set(sheets.find((s) => s.name === n)!.rows.map((r) => r.id)).size;
      assert.deepEqual([size('Expenses'), size('Attendance'), size('Leads')], [2500, 1000, 0]);
    }
  });
  await test('one failing list stops the whole download', async () => {
    await assert.rejects(collectAll(fake(1000, {}, 'payments'), () => undefined), /Payments: no access/);
  });
  await test('a refused sign-in is an error, not an empty file', async () => {
    await assert.rejects(collectAll(fake(1000, { organizations: 0 }), () => undefined), /sign in again/);
  });
  await test('names are added, text stays text, special characters survive', () => {
    const sheets = addNames([
      { name: 'Workers', rows: [{ id: 'w1', full_name: 'Ravi <&> "R"', phone: '0987', note: '=1+1' }] },
      { name: 'Expenses', rows: [{ id: 'e1', employee_id: 'w1', amount: 12.5, ok: true, note: 'bad\u0000\ud800char ₹ 😀' }] },
    ]);
    assert.equal(sheets[1]!.rows[0]!['employee_id (name)'], 'Ravi <&> "R"');
    const files = unzipSync(buildWorkbook(sheets));
    const workers = strFromU8(files['xl/worksheets/sheet1.xml']!), expenses = strFromU8(files['xl/worksheets/sheet2.xml']!);
    assert.ok(workers.includes('Ravi &lt;&amp;&gt; &quot;R&quot;') && workers.includes('>0987<') && workers.includes('>=1+1<') && !workers.includes('<f>'));
    assert.ok(expenses.includes('<v>12.5</v>') && expenses.includes('badchar ₹ 😀'));
  });
  console.log(`ALL OK (${passed})`);
}
void main();
