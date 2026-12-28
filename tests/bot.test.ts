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

const six = ['Arun', 'Bala', 'Chandu', 'Dinesh', 'Eswar', 'Farhan'];
const sixSites: Context = { ...ctx, sites: [{ id: 'm', name: 'Microsoft Datacenter' }, { id: 'a', name: 'Amazon Datacenter' }] };

test('six new workers in one message: one question for all, then one for the site, then one YES', () => {
  let d = draftOf(step('m', x({ workers: six.map((name, i) => ({ name, food: 100 * (i + 1) })) }), null, sixSites));
  assert.equal(d.entries.length, 6);
  const q = describeDraft(d, ctx.today, []);
  assert.match(q, /I read 6 workers: Arun, Bala, Chandu, Dinesh, Eswar, Farhan/);
  assert.match(q, /6 new workers/);
  d = draftOf(step('Arun 700 electrician 9876543210\nBala 800 mason\n3. Chandu - 650, helper\nDinesh 900 welder, Eswar 750 bar bender', null, d, sixSites));
  assert.equal(d.ask?.kind, 'new_worker');
  assert.deepEqual(d.ask?.kind === 'new_worker' && d.ask.indexes, [5], 'only the one left out is asked again');
  d = draftOf(step('700 painter', null, d, sixSites));
  assert.deepEqual(d.entries.map((e) => [e.new_employee?.daily_wage, e.new_employee?.trade]), [[700, 'Electrician'], [800, 'Mason'], [650, 'Helper'], [900, 'Welder'], [750, 'Bar bender'], [700, 'Painter']]);
  assert.equal(d.entries[0]!.new_employee?.phone, '9876543210');
  assert.match(describeDraft(d, ctx.today, []), /Which site are Arun, .* and Farhan working at/);
  const split = draftOf(step('Arun 1, Bala 2, Chandu 1, Dinesh 2, Eswar amazon, Farhan 0', null, d, sixSites));
  assert.deepEqual(split.entries.map((e) => e.project_id), ['m', 'a', 'm', 'a', 'a', undefined]);
  d = draftOf(step('1', null, d, sixSites));
  assert.ok(d.entries.every((e) => e.project_id === 'm'));
  const text = describeDraft(d, ctx.today, []);
  assert.match(text, /6\) Farhan/);
  assert.match(text, /All 6 together: ₹2,100/);
  assert.match(text, /YES to save all 6/);
  assert.equal(step('yes', null, d, sixSites).action, 'confirm');
  const less = draftOf(step('remove Bala', null, d, sixSites));
  assert.deepEqual(less.entries.map((e) => e._name), six.filter((n) => n !== 'Bala'));
});

test('other ways to answer for several new workers', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Arun', site: 'x' }, { name: 'Bala', site: 'x' }] }), null, ctx));
  const got = (s: string) => draftOf(step(s, null, d, ctx)).entries.map((e) => [e.new_employee?.daily_wage, e.new_employee?.trade]);
  assert.deepEqual(got('700 mason\n800 welder'), [[700, 'Mason'], [800, 'Welder']]);
  assert.deepEqual(got('all 700 helper'), [[700, 'Helper'], [700, 'Helper']]);
  assert.deepEqual(got('yes'), [[null, null], [null, null]]);
});

test('thirty workers still fit in one Telegram message', () => {
  const workers = Array.from({ length: 30 }, (_, i) => ({ name: `Worker Number${i}`, is_new: true, daily_wage: 700, job: 'Helper', site: 'microsoft', transport: 500, food: 200, stay: 300, coming_from: 'Hyderabad' }));
  const text = describeDraft(draftOf(step('m', x({ workers }), null, ctx)), ctx.today, []);
  assert.ok(text.length <= 4000, String(text.length));
  assert.match(text, /30\) Worker Number29.*YES to save all 30/s);
});

test('the same name twice in one message is not overwritten', () => {
  const d = draftOf(step('m', x({ workers: [{ name: 'Arun', food: 100 }, { name: 'Arun', food: 200 }, { name: 'Bala', food: 50 }, { name: 'Bala', transport: 60 }] }), null, ctx));
  assert.deepEqual(d.entries.map((e) => [e._name, e.food, e.transport]), [['Arun', 100, undefined], ['Arun', 200, undefined], ['Bala', 50, 60]]);
});

test('deleting a saved entry always needs a YES', () => {
  let d = draftOf(step("Delete Ramesh Kumar's entry for yesterday", x({ intent: 'cancel' }), null, ctx));
  assert.deepEqual([d.entries[0]!.mode, d.entries[0]!.employee_id, d.entries[0]!.entry_date], ['delete', 'w1', '2026-12-27']);
  const text = describeDraft(d, ctx.today, [{ expense: 700, advance: 0, transport: 500, food: 200, stay: 0, other: 0 }]);
  assert.match(text, /Spent: ₹700\nThis whole entry will be DELETED/);
  assert.match(text, /YES to delete/);
  assert.equal(step('yes', null, d, ctx).action, 'confirm');
  assert.equal(step('no', null, d, ctx).action, 'cancel');
  d = draftOf(step('remove suresh', null, null, ctx));
  assert.equal(d.ask?.kind, 'worker');
  assert.doesNotMatch(describeDraft(d, ctx.today, [null]), /NEW/);
  assert.equal(draftOf(step('2', null, d, ctx)).entries[0]!.employee_id, 'w3');
  assert.equal(step('delete Venkat', null, null, ctx).action, 'say');
  assert.equal(step('delete all entries', null, null, ctx).action, 'say');
  assert.equal(step('delete Ramesh entry for 26 december', null, null, ctx).action, 'say', 'an unread date is never taken as today');
  assert.equal(draftOf(step('delete Ramesh entry for 26 december', x({ date: '2026-12-26' }), null, ctx)).entries[0]!.entry_date, '2026-12-26');
  assert.equal(step('delete Ramesh entry for monday', null, null, ctx).action, 'say');
  assert.equal(step('delete Ramesh entry for 2020-01-01', null, null, ctx).action, 'say');
  assert.equal(draftOf(step('remove food for ramesh kumar', x({ intent: 'correct', workers: [{ name: 'Ramesh Kumar', food: 0 }] }), null, ctx)).entries[0]!.mode, 'set');
  assert.equal(draftOf(step('delete ramesh and suresh rao', null, null, ctx)).entries.length, 2);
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
