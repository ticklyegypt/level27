// Pre-deployment checks for the reminder service update that goes with task management (Jan 2).
// Runs the new push/index.ts beside the code live today (test/fixtures/push-live-v2.ts, the same as main and the
// deployed l27-push v2), on made-up records, with every 5-minute run of whole days simulated in Cairo time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ops from '../../js/calc/taskops.js';
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
// Jan 2: that update is live now (test/fixtures/push-live-v3.ts); the claim-release change is checked in push-claim-release.test.mjs.
const NEW = load('../fixtures/push-live-v3.ts'), LIVE = load('../fixtures/push-live-v2.ts');
const coreOf = src => src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end'));
const mk = src => new Function(coreOf(src) + '; return { dueFor, cairoNow, scheduleFor };')();
const N = mk(NEW), L = mk(LIVE);
const OFF = { prayers: false, month: false, ice: false, review: false, check: false };
const docs = (tasks, rem = {}) => ({ settings: { city: 'Cairo', reminders: { ...OFF, ...rem } }, days: {}, ice: {}, months: {}, tasks });
function runs(core, d, fromUtc, toUtc, claimed = new Set()) {
  const sent = [];
  for (let t = Date.parse(fromUtc); t < Date.parse(toUtc); t += 5 * 60e3) {
    const now = core.cairoNow(new Date(t));
    for (const x of core.dueFor(d, now)) if (!claimed.has(x.key)) { claimed.add(x.key); sent.push(x.key); }
  }
  return sent.sort();
}
// Jan 18 to Jan 25 in Cairo (UTC+2): a whole week of runs.
const WEEK = ['2027-01-17T22:00:00Z', '2027-01-24T22:00:00Z'];

test('1. the change is only the task rule: the rest of the file is the live code, line for line', () => {
  const a = NEW.split('\n'), b = LIVE.split('\n'), extra = a.filter(l => !b.includes(l)), gone = b.filter(l => !a.includes(l));
  assert.equal(gone.length, 1); assert.match(gone[0], /t\.done \|\| t\.dropped \|\| !t\.reminder/);
  assert.equal(extra.length, 2); assert.ok(extra.every(l => /deleted|archived/.test(l)));
});

test('2. a week of made-up records with no deleted or archived task: the same reminders, keys and times as live', () => {
  const tasks = {};
  for (let i = 0; i < 40; i++) tasks['t' + i] = { title: 'Made-up task ' + i, date: `2027-01-${String(18 + (i % 7)).padStart(2, '0')}`, reminder: `${String(7 + (i % 14)).padStart(2, '0')}:${i % 2 ? '30' : '05'}`, done: i % 9 === 0, dropped: i % 11 === 0, ...(i % 5 === 0 ? { remindOn: '2027-01-20' } : {}) };
  const d = docs(tasks, { check: { on: true, at: '21:00' }, prayers: true, review: { on: true, at: '15:00', day: 5 } });
  const live = runs(L, d, ...WEEK), next = runs(N, d, ...WEEK);
  assert.ok(live.length > 40); assert.deepEqual(next, live);
});

test('3. deleted and archived tasks never remind, even if a reminder time is still on the record', () => {
  const s = { days: {}, projects: {}, tasks: {
    keep: { title: 'Kept', date: '2027-01-20', reminder: '09:00' },
    del: { title: 'Deleted in the app', date: '2027-01-20', reminder: '09:00' },
    arc: { title: 'Archived in the app', date: '2027-01-20', reminder: '10:00', remindOn: '2027-01-20' } } };
  ops.deleteTask(s, 'del'); ops.archiveTask(s, 'arc');
  // As the app saves them, the live code already skips both (their reminder time is kept aside) ...
  assert.deepEqual(runs(L, docs(s.tasks), ...WEEK), ['task:2027-01-20:keep']);
  assert.deepEqual(runs(N, docs(s.tasks), ...WEEK), ['task:2027-01-20:keep']);
  // ... and a record written by an older copy of the app, flag set but time not cleared, is skipped only by the new code.
  const raw = { x: { title: 'x', date: '2027-01-20', reminder: '09:00', deleted: true }, y: { title: 'y', date: '2027-01-21', reminder: '08:00', archived: true } };
  assert.deepEqual(runs(N, docs(raw), ...WEEK), []);
  assert.deepEqual(runs(L, docs(raw), ...WEEK), ['task:2027-01-20:x', 'task:2027-01-21:y'], 'the gap this update closes');
});

test('4. restored and unarchived tasks follow their own reminder settings again, at the same time and day', () => {
  const s = { days: {}, projects: {}, tasks: {
    a: { title: 'Brought back', date: '2027-01-22', reminder: '07:30' },
    b: { title: 'Unarchived', date: '2027-01-23', reminder: '18:45', remindOn: '2027-01-21' },
    c: { title: 'No reminder', date: '2027-01-22' } } };
  const before = runs(N, docs(structuredClone(s.tasks)), ...WEEK);
  ops.deleteTask(s, 'a'); ops.archiveTask(s, 'b'); ops.deleteTask(s, 'c');
  assert.deepEqual(runs(N, docs(s.tasks), ...WEEK), []);
  ops.restoreTask(s, 'a'); ops.unarchiveTask(s, 'b'); ops.restoreTask(s, 'c');
  assert.deepEqual(runs(N, docs(s.tasks), ...WEEK), before);
  assert.deepEqual(before, ['task:2027-01-21:b', 'task:2027-01-22:a']);
  assert.equal(s.tasks.c.reminder || '', '', 'a task that had no reminder gets none on restore');
});

test('5. switching from the live code to the new one mid-day sends nothing twice (same keys, same sent log)', () => {
  const d = docs({ a: { title: 'a', date: '2027-01-20', reminder: '09:00' }, b: { title: 'b', date: '2027-01-20', reminder: '09:00' } }, { check: { on: true, at: '21:00' } });
  const claimed = new Set(), first = runs(L, d, '2027-01-19T22:00:00Z', '2027-01-20T07:02:00Z', claimed), rest = runs(N, d, '2027-01-20T07:02:00Z', '2027-01-20T22:00:00Z', claimed);
  assert.deepEqual([...first, ...rest].sort(), ['check:2027-01-20', 'task:2027-01-20:a', 'task:2027-01-20:b']);
});

test('6. today’s reminders (the preview the app asks for) leaves out deleted and archived tasks', () => {
  const sch = N.scheduleFor(docs({ a: { title: 'Shown', date: '2027-01-20', reminder: '09:00' }, b: { title: 'Hidden', date: '2027-01-20', reminder: '09:00', deleted: true } }), '2027-01-20', 3);
  assert.deepEqual(sch.map(x => x.body), ['Reminder: Shown']);
});
