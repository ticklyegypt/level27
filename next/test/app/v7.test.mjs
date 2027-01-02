// V7 Adaptive Life OS, first part: proposals from your own records, applied only on confirm, undone exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
const A = await import('../../js/adapt/engine.js');
const { addDays, dow } = await import('../../js/core/time.js');
const T = '2027-03-15', NOW = Date.UTC(2027, 2, 15, 10);
function S0({ longDone = 1, otherDone = 8 } = {}) {
  const days = {}; let l = 0, o = 0;
  for (let i = 1; i <= 28; i++) { const d = addDays(T, -i), long = [6, 0, 1].includes(dow(d));
    days[d] = { date: d, checked: long ? l++ < longDone : o++ < otherDone }; }
  return { settings: { longDays: [6, 0, 1], reminders: { check: { on: true, at: '18:00' }, goals: { on: false, at: '10:00' } } }, days,
    tasks: { t1: { id: 't1', title: 'Fix the shelf', first: addDays(T, -20), date: T }, t2: { id: 't2', title: 'Read', first: addDays(T, -3), date: T }, t3: { id: 't3', title: 'Main one', main: true, first: addDays(T, -30), date: T } },
    goals: { g1: { name: 'Laptop', target: 30000, opening: 5000, date: '2027-06-30', moves: [] } } };
}

test('proposals say what was seen with counts, and reading them changes nothing', () => {
  const S = S0(), before = JSON.stringify({ ...S, settings: { ...S.settings, adapt: undefined } });
  const ps = A.proposals(S, T, NOW), by = Object.fromEntries(ps.map(p => [p.rule, p]));
  assert.deepEqual(ps.map(p => p.rule).sort(), ['checkinEarlier', 'goalReminder', 'longWaits']);
  assert.match(by.checkinEarlier.saw, /1 of 12 days/); assert.match(by.checkinEarlier.change, /18:00 to 16:00/);
  assert.deepEqual(by.longWaits.ops.map(o => o.id), ['t1']); // the main task and a short wait are left alone
  const { adapt, ...rest } = S.settings; assert.equal(JSON.stringify({ ...S, settings: { ...rest, adapt: undefined } }), before);
});
test('no proposal when the pattern is weak or there is too little data', () => {
  assert.ok(!A.proposals(S0({ longDone: 9, otherDone: 12 }), T, NOW).some(p => p.rule === 'checkinEarlier'));
  const S = S0(); S.days = {}; assert.ok(!A.proposals(S, T, NOW).some(p => p.rule === 'checkinEarlier'));
});
test('apply changes exactly what was shown; undo puts it back', () => {
  const S = S0(), ps = A.proposals(S, T, NOW);
  for (const p of ps) A.apply(S, p, { now: NOW, T });
  assert.equal(S.settings.reminders.check.at, '16:00'); assert.equal(S.tasks.t1.date, null); assert.equal(S.settings.reminders.goals.on, true);
  assert.equal(S.tasks.t2.date, T); assert.equal(Object.keys(S.tasks).length, 3);
  for (const e of A.history(S)) A.undo(S, e.id, { now: NOW + 1 });
  assert.equal(S.settings.reminders.check.at, '18:00'); assert.equal(S.tasks.t1.date, T); assert.equal(S.settings.reminders.goals.on, false);
});
test('a change you made yourself in between is never overwritten, by apply or by undo', () => {
  const S = S0(), p = A.proposals(S, T, NOW).find(p => p.rule === 'checkinEarlier');
  S.settings.reminders.check.at = '19:00'; const e = A.apply(S, p, { now: NOW, T });
  assert.equal(S.settings.reminders.check.at, '19:00'); assert.equal(e.skipped, 1);
  const S2 = S0(), p2 = A.proposals(S2, T, NOW).find(p => p.rule === 'longWaits'), e2 = A.apply(S2, p2, { now: NOW, T });
  S2.tasks.t1.date = addDays(T, 2); const r = A.undo(S2, e2.id, { now: NOW + 1 });
  assert.deepEqual(r, { back: 0, kept: 1 }); assert.equal(S2.tasks.t1.date, addDays(T, 2));
  assert.equal(A.undo(S2, e2.id, { now: NOW + 2 }), null); // once only
});
test('a turned-down idea stays away for 30 days, then may come back', () => {
  const S = S0(); A.decline(S, 'goalReminder', NOW);
  assert.ok(!A.proposals(S, T, NOW + 29 * 864e5).some(p => p.rule === 'goalReminder'));
  assert.ok(A.proposals(S, T, NOW + 31 * 864e5).some(p => p.rule === 'goalReminder'));
});

test('weekly review done on another day most weeks: offers to move its reminder, and only then', () => {
  const S = S0(); S.settings.reminders.review = { on: true, at: '16:00', day: 5 }; S.weeks = {};
  for (let i = 1; i <= 5; i++) { let d = addDays(T, -7 * i); while (dow(d) !== 6) d = addDays(d, -1); S.weeks['w' + i] = { setOn: d }; }
  const p = A.proposals(S, T, NOW).find(x => x.rule === 'reviewDay'); assert.ok(p); assert.match(p.saw, /5 of your last 5 weekly reviews on a Saturday/);
  A.apply(S, p, { now: NOW, T }); assert.equal(S.settings.reminders.review.day, 6);
  assert.ok(!A.proposals(S, T, NOW).some(x => x.rule === 'reviewDay'));
  const S2 = S0(); S2.settings.reminders.review = { on: true, at: '16:00', day: 5 }; S2.weeks = { a: { setOn: addDays(T, -8) }, b: { setOn: addDays(T, -14) }, c: { setOn: addDays(T, -20) } };
  assert.ok(!A.proposals(S2, T, NOW).some(x => x.rule === 'reviewDay'));
});
