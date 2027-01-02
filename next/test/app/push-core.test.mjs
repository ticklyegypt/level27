// The reminder sender's rules (push/index.ts, the part between "core start" and "core end"), run in Node.
// Made-up settings only. Nothing is sent: this checks which reminders are due and their keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../../push/index.ts', import.meta.url), 'utf8');
const core = src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end'));
const { dueFor, cairoNow, encryptPush } = new Function(core + '; return { dueFor, cairoNow, encryptPush };')();
const at = (date, hh, mm, dow) => ({ date, mins: hh * 60 + mm, dow });
const docs = (settings, o = {}) => ({ settings, days: {}, ice: {}, months: {}, tasks: {}, ...o });
const keys = xs => xs.map(x => x.key);

test('V1 settings (true/false) work as before', () => {
  assert.deepEqual(keys(dueFor(docs({ reminders: {} }), at('2027-01-20', 18, 2, 3))), ['check:2027-01-20']);
  assert.deepEqual(keys(dueFor(docs({ reminders: { check: false } }), at('2027-01-20', 18, 2, 3))), []);
});
test('a V2 reminder turned off stays off (the old rule sent it anyway)', () => {
  assert.deepEqual(keys(dueFor(docs({ reminders: { check: { on: false, at: '18:00' } } }), at('2027-01-20', 18, 2, 3))), []);
});
test('the V2 chosen time is used', () => {
  const S = { reminders: { check: { on: true, at: '21:30' } } };
  assert.deepEqual(keys(dueFor(docs(S), at('2027-01-20', 18, 2, 3))), []);
  assert.deepEqual(keys(dueFor(docs(S), at('2027-01-20', 21, 31, 3))), ['check:2027-01-20']);
});
test('no check-in reminder once the day is checked', () => {
  assert.deepEqual(keys(dueFor(docs({}, { days: { '2027-01-20': { checked: true } } }), at('2027-01-20', 18, 2, 3))), []);
});
test('task reminders: on the due day, or the chosen reminder day; never for done or let-go tasks', () => {
  const tasks = { a: { title: 'Call the bank', date: '2027-01-20', reminder: '09:00' }, b: { title: 'Undated', remindOn: '2027-01-20', reminder: '09:05' }, c: { title: 'Done', date: '2027-01-20', reminder: '09:00', done: true }, d: { title: 'Dropped', date: '2027-01-20', reminder: '09:00', dropped: true }, e: { title: 'Tomorrow', date: '2027-01-21', reminder: '09:00' }, f: { title: 'Has date but reminds another day', date: '2027-01-20', remindOn: '2027-01-19', reminder: '09:00' } };
  const out = dueFor(docs({ reminders: { check: { on: false } } }, { tasks }), at('2027-01-20', 9, 6, 3));
  assert.deepEqual(keys(out), ['task:2027-01-20:a', 'task:2027-01-20:b']); assert.equal(out[0].payload.body, 'Reminder: Call the bank');
});
test('a reminder is only sent inside its 15-minute window, so a late run still catches it but an old one does not repeat', () => {
  const tasks = { a: { title: 'x', date: '2027-01-20', reminder: '09:00' } }, S = { reminders: { check: { on: false } } };
  assert.equal(dueFor(docs(S, { tasks }), at('2027-01-20', 8, 59, 3)).length, 0);
  assert.equal(dueFor(docs(S, { tasks }), at('2027-01-20', 9, 14, 3)).length, 1);
  assert.equal(dueFor(docs(S, { tasks }), at('2027-01-20', 9, 15, 3)).length, 0);
});
test('payments: reminded on the due day minus the days before, and not once marked paid', () => {
  const S = { reminders: { check: { on: false }, payments: { on: true, at: '10:00', before: 1 } }, debts: [{ id: 'd1', name: 'Phone', dueDay: 5, start: '2026-06', end: '2027-06' }, { id: 'd2', name: 'Ended', dueDay: 5, end: '2026-12' }] };
  assert.deepEqual(keys(dueFor(docs(S), at('2027-01-04', 10, 1, 1))), ['pay:2027-01:d1']);
  assert.deepEqual(keys(dueFor(docs(S, { months: { '2027-01': { paid: { d1: 'own' } } } }), at('2027-01-04', 10, 1, 1))), []);
});
test('payments stay off unless turned on (V1 never had them)', () => {
  assert.deepEqual(keys(dueFor(docs({ reminders: { check: false }, debts: [{ id: 'd1', dueDay: 4 }] }), at('2027-01-04', 10, 1, 1))), []);
});
test('Friday check-in follows its day and time', () => {
  assert.deepEqual(keys(dueFor(docs({ reminders: { check: false, prayers: false } }), at('2027-01-22', 16, 1, 5))), ['review:2027-01-22']);
});
test('each reminder has a stable key, so the sent log stops duplicates', () => {
  const tasks = { a: { title: 'x', date: '2027-01-20', reminder: '09:00' } }, S = { reminders: { check: false } };
  assert.deepEqual(keys(dueFor(docs(S, { tasks }), at('2027-01-20', 9, 1, 3))), keys(dueFor(docs(S, { tasks }), at('2027-01-20', 9, 10, 3))));
});
test('Cairo time: 22:30 UTC on Jan 20 is 00:30 on Jan 21', () => { const n = cairoNow(new Date('2027-01-20T22:30:00Z')); assert.equal(n.date, '2027-01-21'); assert.equal(n.mins, 30); });

test("today's preview lists each reminder once, at the time the 5-minute runs would send it", () => {
  const { scheduleFor } = new Function(core + '; return { scheduleFor };')();
  const S = { city: 'Cairo', reminders: { check: { on: true, at: '21:30' }, prayers: false, month: false, ice: false, review: { on: true, at: '16:00', day: 5 } } };
  const d = docs(S, { tasks: { a: { title: 'Call the bank', date: '2027-01-22', reminder: '10:00' }, b: { title: 'Done one', date: '2027-01-22', reminder: '11:00', done: true } } });
  const list = scheduleFor(d, '2027-01-22', 5);
  assert.deepEqual(list.map(x => x.at), ['10:00 AM', '4:00 PM', '9:30 PM']);
  assert.match(list[0].body, /Call the bank/);
  assert.equal(list.filter(x => /Done one/.test(x.body)).length, 0);
  assert.deepEqual(scheduleFor(docs({ reminders: { check: false, prayers: false, month: false, ice: false, review: false } }), '2027-01-22', 5), []);
});
