/** Conversation rules of the Telegram bot. Run with `npx tsx tests/bot.test.ts`. */
import assert from 'node:assert/strict';
import { describeDraft, parseNewWorkerAnswer, resolveDate, step, type Context, type Draft, type Step } from '../src/lib/bot/conversation';
import { parseExtraction, type Extraction } from '../src/lib/bot/extraction';
import { matchSite, matchWorker } from '../src/lib/bot/match';
import { pickEntryDate, todayInIndia } from '../src/lib/daily/dates';

let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok  ${name}`); }
const x = (v: object): Extraction => { const r = parseExtraction(v); assert.ok(r); return r; };
const draftOf = (s: Step): Draft => { assert.equal(s.action, 'draft'); return (s as { draft: Draft }).draft; };

const ctx: Context = {
  today: '2026-12-28',
  entered: [],
  workers: [
    { id: 'w1', name: 'Ramesh Kumar', code: 'E-1', trade: 'Mason', siteId: 's1' },
    { id: 'w2', name: 'Suresh Reddy', code: 'E-2', trade: 'Welder', siteId: 's1' },
    { id: 'w3', name: 'Suresh Rao', code: 'E-3', trade: 'Helper', siteId: 's1' },
  ],
  sites: [{ id: 's1', name: 'Microsoft Campus' }, { id: 's2', name: 'Lake View Phase 1' }, { id: 's3', name: 'Lake View Phase 2' }],
};
const kumarMessage = x({
  intent: 'entry', date: 'today',
  workers: [{ name: 'Kumar', is_new: true, coming_from: 'Hyderabad', transport: 500, food: '₹500', site: 'microsoft site', days: 2, stay_details: 'office' }],
});

test('the example message: new worker is asked for wage and job, then previewed, then saved on YES', () => {
  let d = draftOf(step('One person entry and his name is Kumar...', kumarMessage, null, ctx));
  assert.equal(d.ask?.kind, 'new_worker');
  assert.match(describeDraft(d, ctx.today, [null]), /new worker.*daily wage, job, phone number/s);
  assert.equal(step('yes', null, d, ctx).action, 'draft', 'YES cannot skip the question');
  d = draftOf(step('700, electrician, 9876543210', null, d, ctx));
  assert.equal(d.ask, null);
  assert.deepEqual(d.entries[0]!.new_employee, { full_name: 'Kumar', phone: '9876543210', address: null, trade: 'Electrician', daily_wage: 700 });
  assert.equal(d.entries[0]!.project_id, 's1');
  const text = describeDraft(d, ctx.today, [null]);
  assert.match(text, /Transport: ₹500/);
  assert.match(text, /Total: ₹1,000/);
  assert.match(text, /Microsoft Campus, 2 days/);
  assert.match(text, /Reply YES to save/);
  assert.equal(step('Yes', null, d, ctx).action, 'confirm');
});

test('the example shows only what is missing, so sending it back keeps the wage already given', () => {
  let d = draftOf(step('Test Kumar is a new worker, wage 800', x({ intent: 'entry', workers: [{ name: 'Test Kumar', is_new: true, daily_wage: 800, transport: 500 }] }), null, ctx));
  const text = describeDraft(d, ctx.today, [null]);
  assert.match(text, /Please send the job, phone number\.\nExample: electrician, 9876543210$/);
  d = draftOf(step(text.split('Example: ')[1]!, null, d, ctx));
  assert.equal(d.entries[0]!.new_employee?.daily_wage, 800);
  assert.equal(d.entries[0]!.new_employee?.trade, 'Electrician');
});

test('a similar name is a question, never a silent guess', () => {
  const m = matchWorker('Kumar', ctx.workers);
  assert.equal(m.kind, 'ask');
  let d = draftOf(step('Kumar food 200', x({ intent: 'entry', workers: [{ name: 'Kumar', food: 200 }] }), null, ctx));
  assert.match(describeDraft(d, ctx.today, [null]), /Which Kumar\?\n1\. Ramesh Kumar/);
  d = draftOf(step('1', null, d, ctx));
  assert.equal(d.entries[0]!.employee_id, 'w1');
  assert.equal(d.ask, null);
});

test('two workers with the same first name, and NEW as the answer', () => {
  const d = draftOf(step('Suresh food 200', x({ intent: 'entry', workers: [{ name: 'Suresh', food: 200 }] }), null, ctx));
  assert.equal(d.ask?.kind, 'worker');
  assert.equal(draftOf(step('2', null, d, ctx)).entries[0]!.employee_id, 'w3');
  assert.equal(draftOf(step('reddy', null, d, ctx)).entries[0]!.employee_id, 'w2');
  assert.equal(draftOf(step('new worker', null, d, ctx)).ask?.kind, 'new_worker');
  assert.equal(draftOf(step('9', x({ intent: 'entry', workers: [] }), d, ctx)).entries[0]!.employee_id, undefined);
});

test('exact names and unique beginnings are taken', () => {
  assert.deepEqual(matchWorker('suresh  RAO', ctx.workers), { kind: 'one', item: ctx.workers[2] });
  assert.deepEqual(matchWorker('Ramesh', ctx.workers), { kind: 'one', item: ctx.workers[0] });
  assert.equal(matchWorker('Ramesj', ctx.workers).kind, 'ask', 'a typo asks');
  assert.equal(matchWorker('Venkat', ctx.workers).kind, 'none');
});

test('sites: noise words ignored, several matches ask, unknown is kept as text', () => {
  assert.equal(matchSite('the Microsoft site', ctx.sites).kind, 'one');
  assert.equal(matchSite('lake view', ctx.sites).kind, 'ask');
  assert.equal(matchSite('Amazon', ctx.sites).kind, 'none');
  const d = draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', site: 'lake view', food: 100 }] }), null, ctx));
  assert.equal(draftOf(step('2', null, d, ctx)).entries[0]!.project_id, 's3');
  const none = draftOf(step('0', null, d, ctx)).entries[0]!;
  assert.equal(none.project_id, undefined);
  assert.equal(none.site_name, 'lake view');
  assert.equal(draftOf(step('no', null, d, ctx)).entries[0]!.site_name, 'lake view', '"no" answers the site question');
});

test('no site mentioned: the assigned site is used, otherwise the bot asks', () => {
  const free: Context = { ...ctx, workers: [{ id: 'w1', name: 'Ramesh Kumar', code: 'E-1', trade: 'Mason' }], sites: [{ id: 'm', name: 'Microsoft Datacenter' }, { id: 'a', name: 'Amazon Datacenter' }] };
  const food = x({ workers: [{ name: 'Ramesh Kumar', food: 100 }] });
  assert.equal(draftOf(step('m', food, null, ctx)).entries[0]!.project_id, 's1');
  const d = draftOf(step('m', food, null, free));
  assert.match(describeDraft(d, ctx.today, [null]), /Which site is Ramesh Kumar working at\?\n1\. Microsoft Datacenter\n2\. Amazon Datacenter/);
  assert.equal(draftOf(step('2', null, d, free)).entries[0]!.project_id, 'a');
  assert.equal(draftOf(step('amazon', null, d, free)).entries[0]!.project_id, 'a');
  assert.equal(draftOf(step('0', null, d, free)).ask, null);
  const google = draftOf(step('google office', x({ workers: [{ site: 'google office' }] }), d, free));
  assert.equal(google.entries[0]!.site_name, 'google office', 'any other site can be typed');
  assert.equal(draftOf(step('m', food, null, { ...free, entered: ['w1|2026-12-28'] })).ask, null, 'a day already entered keeps its site');
  assert.equal(draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', advance: 500 }] }), null, free)).ask, null, 'an advance alone is not a work day');
  assert.equal(matchSite('microsoft data center', free.sites).kind, 'one');
  assert.equal(matchSite('Amazon data centre', free.sites).kind, 'one');
  assert.equal(matchSite('datacenter', free.sites).kind, 'ask');
});

test('the PDF is sent only when asked, also without the AI', () => {
  assert.deepEqual(step("Send today's PDF", null, null, ctx), { action: 'report', date: '2026-12-28' });
  assert.deepEqual(step('pdf', null, null, ctx), { action: 'report', date: '2026-12-28' });
  assert.deepEqual(step('yesterday report', null, null, ctx), { action: 'report', date: '2026-12-27' });
});

test('changing the draft before saving', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', food: 500 }] }), null, ctx));
  const c = draftOf(step('food should be 300', x({ intent: 'correct', workers: [{ food: 300 }] }), d, ctx));
  assert.equal(c.entries.length, 1);
  assert.equal(c.entries[0]!.food, 300);
  assert.equal(c.entries[0]!.mode, 'add', 'nothing saved yet, so this is still a new entry');
  assert.equal(d.entries[0]!.food, 500, 'the stored draft is not mutated');
});

test('a correction to a saved day replaces the amount and shows the old one', () => {
  const d = draftOf(step('change ramesh kumar food to 300', x({ intent: 'correct', workers: [{ name: 'Ramesh Kumar', food: 300 }] }), null, ctx));
  assert.equal(d.entries[0]!.mode, 'set');
  assert.equal('transport' in d.entries[0]!, false, 'amounts not mentioned are left alone');
  assert.match(describeDraft(d, ctx.today, [{ expense: 1000, advance: 0, transport: 500, food: 500, stay: 0, other: 0 }]), /Food: ₹300 \(was ₹500\)/);
});

test('a second message for a saved day says it will be added', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', food: 200 }] }), null, ctx));
  assert.match(describeDraft(d, ctx.today, [{ expense: 1000, advance: 0, transport: 500, food: 500, stay: 0, other: 0 }]), /ADDED, making ₹1,200/);
});

test('several workers in one message', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', food: 200 }, { name: 'Suresh Rao', advance: 1000 }] }), null, ctx));
  assert.equal(d.entries.length, 2);
  const text = describeDraft(d, ctx.today, [null, null]);
  assert.match(text, /1\) Ramesh Kumar/);
  assert.match(text, /Advance \(cut from wages\): ₹1,000/);
});

test('the AI cannot confirm or cancel on its own', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Ramesh Kumar', food: 200 }] }), null, ctx));
  assert.equal(step('kumar is going tomorrow', x({ intent: 'confirm', workers: [] }), d, ctx).action, 'draft');
  assert.equal(step('kumar is going tomorrow', x({ intent: 'cancel', workers: [] }), d, ctx).action, 'draft');
  assert.equal(step('NO', null, d, ctx).action, 'cancel');
  assert.equal(step('yes', null, null, ctx).action, 'unclear');
});

test('questions, reports and help', () => {
  assert.deepEqual(step('how much on kumar this month', x({ intent: 'question', question_worker: 'Kumar', question_period: 'month' }), null, ctx), { action: 'question', worker: 'Kumar', period: 'month' });
  assert.deepEqual(step('send yesterday pdf', x({ intent: 'report', date: 'yesterday' }), null, ctx), { action: 'report', date: '2026-12-27' });
  assert.equal(step('/start', null, null, ctx).action, 'help');
  assert.equal(step('blah', null, null, ctx).action, 'unclear');
});

test('dates', () => {
  assert.equal(resolveDate('2026-12-20', ctx.today).date, '2026-12-20');
  assert.equal(resolveDate('2027-01-01', ctx.today).date, ctx.today);
  assert.equal(resolveDate('2020-01-01', ctx.today).date, ctx.today);
  assert.equal(resolveDate('2026-02-31', ctx.today).date, ctx.today);
  assert.equal(todayInIndia(new Date('2026-12-27T19:00:00Z')), '2026-12-28', '00:30 IST is already the next day');
  assert.equal(pickEntryDate('2027-01-01', ctx.today), ctx.today);
});

test('wage answers in different shapes', () => {
  assert.deepEqual(parseNewWorkerAnswer('9876543210, 1,200 mason'), { wage: 1200, phone: '9876543210', trade: 'Mason' });
  assert.deepEqual(parseNewWorkerAnswer('Rs. 700 per day'), { wage: 700 });
  assert.deepEqual(parseNewWorkerAnswer('+91 98765 43210'), { phone: '9876543210' });
  assert.deepEqual(parseNewWorkerAnswer('his job is bar bender and wage is 850'), { wage: 850, trade: 'Bar bender' });
});

test('bad AI output is contained', () => {
  assert.equal(parseExtraction('sorry, I cannot'), null);
  assert.equal(parseExtraction(null), null);
  const r = parseExtraction('```json\n{"intent":"weird","workers":[{"name":"A B","food":"-5","transport":"Rs. 1,500","days":"two","phone":"null"},null]}\n```');
  assert.ok(r);
  assert.equal(r.intent, 'entry');
  assert.equal(r.workers[0]!.food, null);
  assert.equal(r.workers[0]!.transport, 1500);
  assert.equal(r.workers[0]!.days, null);
  assert.equal(r.workers[0]!.phone, null);
});

console.log(`\n${passed} passed`);
