// V5, V6 and V7 together, on one made-up record set: what-ifs turn into automations only through the V5 builder,
// V7 changes stay separate from V5 runs, and the approval, undo and stop rules of each still hold.
import test from 'node:test';
import assert from 'node:assert/strict';
const Ag = await import('../../js/agent/engine.js');
const Sim = await import('../../js/sim/engine.js');
const Ad = await import('../../js/adapt/engine.js');
const { addDays, dow } = await import('../../js/core/time.js');

const T = '2027-03-01', NOW = Date.UTC(2027, 2, 1, 8); // a Monday, the 1st
let n = 0; const makeId = () => 'id' + (++n);
function S0() {
  const days = {}; let l = 0;
  for (let i = 1; i <= 28; i++) { const d = addDays(T, -i), long = [6, 0, 1].includes(dow(d)); days[d] = { date: d, checked: long ? l++ < 1 : true }; }
  days['2027-02-10'] = { ...days['2027-02-10'], spends: [{ id: 'x1', a: 9000, c: 'food', n: 'x', t: 1 }] };
  const weeks = {}; for (let i = 1; i <= 5; i++) { let d = addDays(T, -7 * i); while (dow(d) !== 6) d = addDays(d, -1); weeks['w' + i] = { setOn: d }; }
  return {
    settings: { longDays: [6, 0, 1], debts: [{ id: 'd1', name: 'Phone', monthly: 1000, start: '2026-06', end: '2027-05' }],
      reminders: { check: { on: true, at: '18:00' }, review: { on: true, at: '16:00', day: 5 }, goals: { on: false, at: '10:00' } } },
    months: { '2026-12': { start: 12000 }, '2027-01': { start: 12000 }, '2027-02': { start: 12000 }, '2027-03': { start: 12000 } },
    days, weeks,
    tasks: { t1: { id: 't1', title: 'Fix the shelf', first: addDays(T, -20), date: addDays(T, -2) }, t2: { id: 't2', title: 'Call the bank', first: addDays(T, -3), date: addDays(T, -1) } },
    goals: { g1: { name: 'Laptop', target: 30000, opening: 5000, date: '2027-06-30', moves: [] } },
    automations: {}, agentRuns: {},
  };
}
const snap = S => JSON.stringify(S);

test('a V6 what-if becomes a V5 automation only through the builder, and its runs only remind', () => {
  const S = S0(), before = snap(S);
  const drafts = Sim.agentDrafts(S, T, { savePerMonth: 1500 });
  assert.equal(snap(S), before, 'looking at what-ifs changes nothing');
  const saving = drafts.find(d => d.auto.name === 'Savings reminder'); assert.ok(saving);
  assert.deepEqual(Ag.validate(saving.auto, S), []);
  const saved = Ag.saveAutomation(S, structuredClone(saving.auto), { now: NOW, makeId }); assert.ok(saved.ok);
  const runs = Ag.tick(S, { T, mins: 10 * 60 + 1, now: NOW, makeId });
  assert.equal(runs.length, 1); assert.equal(runs[0].status, 'done', 'a reminder changes no record, so there is nothing to approve');
  assert.ok(runs[0].steps.every(st => st.ops.length === 0));
  assert.deepEqual(S.tasks, S0().tasks); assert.deepEqual(S.goals, S0().goals); assert.deepEqual(S.months, S0().months);
  assert.equal(Ag.tick(S, { T, mins: 10 * 60 + 6, now: NOW + 3e5, makeId }).length, 0, 'once a month, not every 5 minutes');
});

test('V7 changes reminders in settings only; V5 automations and runs are left as they were, and undo is exact', () => {
  const S = S0();
  Ag.saveAutomation(S, { name: 'Morning briefing', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] }, { now: NOW, makeId });
  const autos = snap(S.automations), runs = snap(S.agentRuns);
  const ps = Ad.proposals(S, T, NOW), rules = ps.map(p => p.rule).sort();
  assert.ok(rules.includes('reviewDay') && rules.includes('checkinEarlier'), rules.join());
  for (const p of ps.filter(p => ['reviewDay', 'checkinEarlier'].includes(p.rule))) Ad.apply(S, p, { now: NOW, T });
  assert.equal(S.settings.reminders.review.day, 6); assert.equal(S.settings.reminders.check.at, '16:00');
  assert.equal(snap(S.automations), autos); assert.equal(snap(S.agentRuns), runs);
  for (const h of Ad.history(S)) Ad.undo(S, h.id, { now: NOW + 5 });
  assert.deepEqual(S.settings.reminders.review, { on: true, at: '16:00', day: 5 }); assert.equal(S.settings.reminders.check.at, '18:00');
});

test('emergency stop covers automations made from what-ifs, and a V7 change never turns them back on', () => {
  const S = S0();
  for (const d of Sim.agentDrafts(S, T, { savePerMonth: 1500 })) Ag.saveAutomation(S, structuredClone(d.auto), { now: NOW, makeId });
  Ag.tick(S, { T, mins: 10 * 60 + 1, now: NOW, makeId });
  const r = Ag.emergencyStop(S, NOW + 1);
  assert.ok(r.off >= 1); assert.equal(Ag.queue(S).length, 0);
  for (const p of Ad.proposals(S, T, NOW + 2)) Ad.apply(S, p, { now: NOW + 2, T });
  assert.ok(Object.values(S.automations).every(a => !a.enabled));
  assert.equal(Ag.tick(S, { T: addDays(T, 1), mins: 10 * 60 + 1, now: NOW + 864e5, makeId }).length, 0);
});

test('a task V7 sent back to the Inbox is not pulled to today by the V5 past-due sweep; undo gives its day back', () => {
  const S = S0();
  const wait = Ad.proposals(S, T, NOW).find(p => p.rule === 'longWaits'); assert.ok(wait);
  Ad.apply(S, wait, { now: NOW, T }); assert.equal(S.tasks.t1.date, null);
  assert.ok(!Ag.saveAutomation(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }], mode: 'auto' }, { now: NOW, makeId }).ok, 'moving tasks cannot be set to run without asking');
  assert.ok(Ag.saveAutomation(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] }, { now: NOW, makeId }).ok);
  const [run] = Ag.tick(S, { T, mins: 9 * 60 + 1, now: NOW, makeId });
  assert.equal(run.status, 'waiting', 'moving tasks changes records, so it waits for your OK');
  assert.equal(S.tasks.t2.date, addDays(T, -1), 'nothing moved before you approve');
  Ag.approve(S, run.id, { T, now: NOW + 1, makeId });
  assert.equal(S.tasks.t1.date, null, 'the Inbox task stays in the Inbox'); assert.equal(S.tasks.t2.date, T, 'the other past-due task moved');
  Ad.undo(S, Ad.history(S)[0].id, { now: NOW + 9 }); assert.equal(S.tasks.t1.date, addDays(T, -2));
});

test('two devices offline make the same run once, and what-ifs still read the same records afterwards', () => {
  const S = S0(); Ag.saveAutomation(S, { name: 'Brief', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] }, { now: NOW, makeId });
  const a = structuredClone(S), b = structuredClone(S);
  const ra = Ag.tick(a, { T, mins: 8 * 60 + 2, now: NOW, makeId }), rb = Ag.tick(b, { T, mins: 8 * 60 + 4, now: NOW + 9e4, makeId });
  assert.equal(ra[0].id, rb[0].id);
  assert.deepEqual(Sim.simulate(a, T, {}).months.map(m => m.low), Sim.simulate(S0(), T, {}).months.map(m => m.low));
});
