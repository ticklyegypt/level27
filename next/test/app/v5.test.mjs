// V5 Personal Agent: automations, approval queue, undo, failure recovery, pause and emergency stop. Made-up records only.
import test from 'node:test';
import assert from 'node:assert/strict';
const A = await import('../../js/agent/engine.js');

const T = '2027-01-20'; // a Wednesday
let n = 0; const makeId = () => 'id' + (++n);
const base = () => ({
  settings: { longDays: [], debts: [] }, months: { '2027-01': { start: 3000 } }, days: { '2027-01-20': { date: T, spends: [{ id: 's1', a: 2500, c: 'food', n: 'Big shop', t: 1 }] } },
  tasks: { t1: { title: 'Call the bank', date: '2027-01-14', done: false, priority: 'high' }, t2: { title: 'Fix the bike', date: T, done: false }, t3: { title: 'Old done', date: '2027-01-10', done: true } },
  automations: {}, agentRuns: {},
});
const ctx = (mins = 600, day = T) => ({ T: day, mins, now: Date.parse(day + 'T08:00:00Z') + mins * 6e4, makeId });
const add = (S, auto) => { const r = A.saveAutomation(S, auto, { now: 1, makeId }); assert.ok(r.ok, JSON.stringify(r.problems)); return r.id; };

test('validation names each problem in plain words and refuses "run without asking" for moves', () => {
  const S = base();
  assert.deepEqual(A.validate({ name: '', trigger: { type: 'daily' }, actions: [] }, S), ['Give it a name.', 'Pick a time.', 'Add at least one action.']);
  assert.match(A.validate({ name: 'x', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }], mode: 'auto' }, S).join(' '), /always asks first/);
  assert.match(A.validate({ name: 'x', trigger: { type: 'monthly', monthday: 31, time: '09:00' }, actions: [{ type: 'briefing' }] }, S).join(' '), /1 to 28/);
});
test('a daily briefing fires once after its time, writes only inside the run, and is not made up the next day', () => {
  const S = base(), before = JSON.stringify(S.tasks), id = add(S, { name: 'Morning', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] });
  assert.equal(A.tick(S, ctx(7 * 60)).length, 0);
  const [r] = A.tick(S, ctx(8 * 60 + 5)); assert.equal(r.status, 'done'); assert.match(r.steps[0].summary, /^Wednesday\. 1 task for today and 1 past its day\. Start with 1\. Call the bank.*Money left this month: 500 EGP/);
  assert.equal(A.tick(S, ctx(9 * 60)).length, 0, 'same slot does not fire twice'); assert.equal(JSON.stringify(S.tasks), before);
  assert.equal(A.tick(S, ctx(7 * 60, '2027-01-21')).length, 0, 'the next morning before 8 does not make up anything');
  assert.equal(S.automations[id].last, 'd' + T);
});
test('adding a task asks first by default; approval adds it, undo marks it dropped and never deletes', () => {
  const S = base(), id = add(S, { name: 'Review', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'create_task', title: 'Weekly review', area: 'mind', in_days: 1 }] });
  const [r] = A.tick(S, ctx(600)); assert.equal(r.status, 'waiting'); assert.equal(A.queue(S).length, 1); assert.equal(Object.keys(S.tasks).length, 3);
  const a = A.approve(S, r.id, ctx(601)); assert.ok(a.ok); const made = Object.entries(S.tasks).find(([, t]) => t.source === 'agent');
  assert.equal(made[1].date, '2027-01-21'); assert.equal(made[1].agentRun, r.id);
  assert.ok(A.undo(S, r.id, 2).ok); assert.equal(S.tasks[made[0]].status, 'dropped'); assert.ok(S.tasks[made[0]]); assert.equal(S.agentRuns[r.id].status, 'undone');
  assert.equal(A.undo(S, r.id, 3).ok, false, 'undo works once');
  assert.ok(id);
});
test('"Run without asking" adds the task at once; moving tasks still waits', () => {
  const S = base();
  add(S, { name: 'Auto add', mode: 'auto', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'create_task', title: 'Water plants', area: 'home', in_days: 0 }] });
  add(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  const runs = A.tick(S, ctx(600)), by = Object.fromEntries(runs.map(r => [r.name, r]));
  assert.equal(by['Auto add'].status, 'done'); assert.equal(by.Sweep.status, 'waiting'); assert.equal(S.tasks.t1.date, '2027-01-14');
  assert.match(by.Sweep.steps[0].summary, /Move 1 past-due task to today: Call the bank/);
});
test('approval prepares again, so a task you moved yourself meanwhile is not moved back', () => {
  const S = base(); add(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  const [r] = A.tick(S, ctx(600)); S.tasks.t1.date = '2027-01-25';
  const a = A.approve(S, r.id, ctx(610)); assert.ok(a.ok); assert.equal(S.tasks.t1.date, '2027-01-25'); assert.match(a.run.steps[0].summary, /No task is past its day/);
});
test('undo of a move puts the old day back, unless you changed the task since', () => {
  const S = base(); add(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  const [r] = A.tick(S, ctx(600)); A.approve(S, r.id, ctx(601)); assert.equal(S.tasks.t1.date, T);
  assert.ok(A.undo(S, r.id, 5).ok); assert.equal(S.tasks.t1.date, '2027-01-14');
  const S2 = base(); add(S2, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  const [r2] = A.tick(S2, ctx(600)); A.approve(S2, r2.id, ctx(601)); S2.tasks.t1.date = '2027-01-22';
  const u = A.undo(S2, r2.id, 5); assert.equal(S2.tasks.t1.date, '2027-01-22'); assert.match(u.notes[0], /changed since/);
});
test('a failing step undoes the steps before it, so the run is all or nothing, and it can be tried again', () => {
  const S = base(); const id = add(S, { name: 'Two', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'create_task', title: 'A', in_days: 0 }, { type: 'move_overdue' }] });
  const [r] = A.tick(S, ctx(600)); const before = JSON.stringify(Object.values(S.tasks).filter(t => t.status !== 'dropped'));
  const a = A.approve(S, r.id, { ...ctx(601), fail: o => o.op === 'move_task' }); assert.equal(a.ok, false); assert.equal(S.agentRuns[r.id].status, 'failed');
  assert.equal(JSON.stringify(Object.values(S.tasks).filter(t => t.status !== 'dropped')), before, 'the added task was dropped again and nothing moved');
  const again = A.retry(S, r.id, ctx(602)); assert.equal(again.status, 'waiting'); assert.equal(again.automation, id);
});
test('pause stops every run; emergency stop also switches automations off and cancels waiting approvals', () => {
  const S = base(); add(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  add(S, { name: 'Morning', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] });
  A.setPaused(S, true, 1); assert.equal(A.tick(S, ctx(600)).length, 0); A.setPaused(S, false, 2);
  const runs = A.tick(S, ctx(600)); assert.equal(runs.length, 2);
  const s = A.emergencyStop(S, 3); assert.deepEqual(s, { off: 2, cancelled: 1 }); assert.equal(A.queue(S).length, 0);
  assert.equal(A.approve(S, runs[0].id, ctx(601)).ok, false); assert.ok(Object.values(S.automations).every(a => !a.enabled));
  A.clearStop(S, 4); assert.equal(S.settings.agent.paused, true, 'clearing the stop leaves everything paused until you resume');
});
test('weekly runs once a week, late if missed; money_low fires once a month; unanswered approvals expire after 7 days', () => {
  const S = base(); add(S, { name: 'Sat plan', trigger: { type: 'weekly', weekday: 6, time: '10:00' }, actions: [{ type: 'draft_plan' }] });
  const [w] = A.tick(S, ctx(600)); assert.equal(w.slot, 'w2027-01-16'); assert.ok(Array.isArray(w.steps[0].drafts)); assert.equal(A.tick(S, ctx(700)).length, 0);
  add(S, { name: 'Low', trigger: { type: 'money_low', amount: 1000 }, actions: [{ type: 'create_task', title: 'Check spending', in_days: 0 }] });
  const [m] = A.tick(S, ctx(601)); assert.equal(m.slot, 'l2027-01'); assert.equal(A.tick(S, ctx(602, '2027-01-25')).filter(r => r.name === 'Low').length, 0);
  A.tick(S, { ...ctx(603), now: m.at + 8 * 864e5 }); assert.equal(S.agentRuns[m.id].status, 'expired');
});
test('describe says when it runs and whether it asks', () => {
  assert.equal(A.describe({ trigger: { type: 'weekly', weekday: 6, time: '10:00' }, actions: [{ type: 'draft_plan' }], mode: 'ask' }), 'Every Saturday at 10:00: draft a plan for the week. Asks you first.');
  assert.equal(A.TEMPLATES.every(t => A.validate({ ...t }, base()).length === 0), true);
});

// ---- added Jan 2: conditions, next run, partial approval, rollback, pause for a while, two devices offline ----
test('a long-day condition skips the day without making it up', () => {
  const S = base(); S.settings.longDays = [3]; // Wednesday
  const id = add(S, { name: 'Brief', condition: 'skip_long', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] });
  assert.equal(A.tick(S, ctx(600)).length, 0); assert.equal(S.automations[id].last, 'd' + T, 'the slot is used up'); assert.match(A.describe(S.automations[id]), /Not on long days/);
  assert.equal(A.tick(S, ctx(600, '2027-01-21')).length, 1);
});
test('on a long day the briefing is shorter', () => {
  const S = base(); S.settings.longDays = [3]; const long = A.briefing(S, T); S.settings.longDays = []; const normal = A.briefing(S, T);
  assert.match(long, /a long day/); assert.ok(long.length < normal.length); assert.ok(!/Start with/.test(long));
});
test('next run: later today, or the next allowed day, or the next weekly slot', () => {
  const S = base(), id = add(S, { name: 'B', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] });
  assert.deepEqual(A.nextRun(S.automations[id], S, T, 7 * 60), { date: T, time: '08:00' });
  assert.deepEqual(A.nextRun(S.automations[id], S, T, 9 * 60), { date: '2027-01-21', time: '08:00' });
  const w = add(S, { name: 'W', trigger: { type: 'weekly', weekday: 6, time: '10:00' }, actions: [{ type: 'draft_plan' }] });
  assert.deepEqual(A.nextRun(S.automations[w], S, T, 600), { date: '2027-01-23', time: '10:00' });
  S.automations[id].enabled = false; assert.equal(A.nextRun(S.automations[id], S, T, 600), null);
});
test('approving only some changes applies just those and notes the rest', () => {
  const S = base(); S.tasks.t4 = { title: 'Old one', date: '2027-01-12', done: false };
  add(S, { name: 'Sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] });
  const [r] = A.tick(S, ctx(600)); assert.equal(r.steps[0].ops.length, 2);
  const a = A.approve(S, r.id, { ...ctx(601), only: [0] }); assert.ok(a.ok);
  const moved = ['t1', 't4'].filter(k => S.tasks[k].date === T); assert.equal(moved.length, 1); assert.match(a.run.steps[0].notes.join(' '), /1 left out by you/);
});
test('rollback undoes every change since a moment, newest first, and leaves older ones', () => {
  const S = base(); add(S, { name: 'Auto', mode: 'auto', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'create_task', title: 'A', in_days: 0 }] });
  const [r1] = A.tick(S, ctx(600)); const [r2] = A.tick(S, ctx(600, '2027-01-21'));
  const res = A.rollbackSince(S, r2.at, 9e15); assert.equal(res.undone, 1); assert.equal(S.agentRuns[r1.id].status, 'done'); assert.equal(S.agentRuns[r2.id].status, 'undone');
});
test('pause for a while carries on by itself after the time', () => {
  const S = base(); add(S, { name: 'B', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] });
  const c = ctx(600); A.pauseFor(S, 2, c.now); assert.equal(A.tick(S, c).length, 0);
  assert.equal(A.tick(S, { ...ctx(600, '2027-01-21'), now: c.now + 3 * 36e5 }).length, 1); assert.equal(S.settings.agent.paused, false);
});
test('two devices running the same automation offline make the same run and the same task, so syncing keeps one', () => {
  const a = base(), b = base(), auto = { id: 'au1', name: 'Auto', mode: 'auto', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'create_task', title: 'Water plants', in_days: 0 }] };
  A.saveAutomation(a, auto, { now: 1, makeId }); A.saveAutomation(b, auto, { now: 1, makeId });
  const [ra] = A.tick(a, ctx(600)), [rb] = A.tick(b, ctx(610));
  assert.equal(ra.id, rb.id); assert.deepEqual(Object.keys(a.tasks).sort(), Object.keys(b.tasks).sort());
  const merged = { ...a.tasks, ...b.tasks }; assert.equal(Object.values(merged).filter(t => t.title === 'Water plants').length, 1);
});
