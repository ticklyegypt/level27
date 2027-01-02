// Task management: edit, reschedule, duplicate, archive, delete with confirmation and undo, Recently deleted,
// XP kept consistent, deleted tasks left out of every list and reminder, and a deletion synced between two devices.
// Made-up tasks and the demo sample data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
// A fixed Friday at noon in Cairo, as in screens.test.mjs.
globalThis.sessionStorage = { getItem: k => k === 'l27-test-clock' ? String(Date.parse('2027-01-01T10:00:00Z')) : null, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {}; globalThis.location = { hash: '#/plan/today' };
globalThis.document = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const st = await import('../../js/core/store.js');
const { today, addDays, isoWeek } = await import('../../js/core/time.js');
const ops = await import('../../js/calc/taskops.js');
const { views, projectProgress } = await import('../../js/calc/plan.js');
const sh = await import('../../js/screens/shared.js');
const { dueReminders, activeReminders } = await import('../../js/core/reminders.js');
const { buildSuggestions } = await import('../../js/calc/suggestions.js');
const { periodReport } = await import('../../js/calc/reports.js');
const { insights } = await import('../../js/calc/insights.js');
const { badges } = await import('../../js/screens/you.js');
const { stepDone, prepTask, prepTaskId } = await import('../../js/calc/career-prep.js');
const { taskForm } = await import('../../js/flows/taskform.js');
const { merge, createSync, openStore } = await import('../../js/sync/engine.js');
const { demoServer } = await import('../../js/sync/transport-demo.js');
const plan = await import('../../js/screens/plan.js');
const { totalXP } = await import('../../js/calc/xp.js');

const T = today();
await st.boot({ idb: new IDBFactory(), delay: 0, lock: f => f(), noChannel: true, noTimers: true });
const S = () => st.state();
const xp = (d, a) => S().days[d]?.xp?.[a] || 0;
const add = o => sh.newTask({ title: 'Made-up task', date: T, ...o });
const ids = list => list.map(t => t.id);
const allViews = () => { const V = views(sh.allTasks(), T); return [...V.today, ...V.tomorrow, ...V.upcoming, ...V.overdue, ...V.completed, ...V.inbox, ...V.dropped]; };
const fifty = () => badges(S(), T).find(b => b.n === 'Fifty done').prog;
const doneInReport = () => periodReport(S(), addDays(T, -30), T).tasks;
/** One insight by its id, looking past the three shown at a time. */
const insight = id => { const dis = []; for (let i = 0; i < 20; i++) { const r = insights(S(), T, dis); const x = r.items.find(y => y.id === id); if (x || !r.items.length) return x || null; dis.push(...r.items.map(y => ({ id: y.id, week: isoWeek(T) }))); } return null; };

test('edit: the task form opens only for a task that exists and is not deleted', () => {
  const id = add({ title: 'Edit me' }); sh.taskDelete(id);
  assert.equal(taskForm({ id }), undefined, 'a deleted task gets no form (and no page is touched)');
  assert.equal(taskForm({ id: 'no-such-task' }), undefined);
  assert.throws(() => taskForm({ id: 't2' }), 'a normal task opens the form (no page here, so opening it throws)');
  const src = readFileSync(new URL('../../js/flows/taskform.js', import.meta.url), 'utf8');
  assert.match(src, /data-del>Delete<\/button>/); assert.match(src, /confirmDelete\(id\)/, 'the form\u2019s Delete asks first');
});

test('reschedule: a new due day, the first day kept, a reminder on the old day moves with it', () => {
  const id = add({ title: 'Move me', date: addDays(T, -2), reminder: '09:00', remindOn: addDays(T, -2) });
  sh.setRank(id, 'main', T); const first = S().tasks[id].first;
  assert.ok(sh.taskReschedule(id, addDays(T, 3)));
  const t = S().tasks[id];
  assert.deepEqual([t.date, t.first, t.remindOn, t.main, t.reminded], [addDays(T, 3), first, addDays(T, 3), false, null]);
  const own = add({ title: 'Own reminder day', date: T, reminder: '08:00', remindOn: addDays(T, 1) });
  sh.taskReschedule(own, addDays(T, 5)); assert.equal(S().tasks[own].remindOn, addDays(T, 1), 'a reminder on a day of its own stays');
  const inbox = add({ title: 'From the Inbox', date: null }); sh.taskReschedule(inbox, addDays(T, 2));
  assert.deepEqual([S().tasks[inbox].date, S().tasks[inbox].first], [addDays(T, 2), addDays(T, 2)]);
  assert.equal(sh.taskReschedule(id, 'soon'), false, 'not a date');
  const dn = add({ title: 'Done one', status: 'done' }); assert.equal(sh.taskReschedule(dn, addDays(T, 1)), false, 'a done task keeps its day');
});

test('duplicate: a new id, not done, no priority, no XP, same details', () => {
  const id = add({ title: 'Copy me', project: 'p1', priority: 'high', reminder: '07:30', area: 'career' });
  sh.toggleTask(id); sh.setRank(id, 'main', T);
  const x0 = totalXP(S().days), n0 = Object.keys(S().tasks).length;
  const c = sh.taskDuplicate(id); assert.ok(c && c !== id);
  const t = S().tasks[c];
  assert.equal(Object.keys(S().tasks).length, n0 + 1);
  assert.deepEqual([t.title, t.project, t.priority, t.area, t.reminder, t.date, t.done, t.main, t.second, t.status, t.copyOf], ['Copy me', 'p1', 'high', 'career', '07:30', T, false, false, false, 'open', id]);
  assert.equal(totalXP(S().days), x0, 'duplicating gives no XP');
});

test('archive: out of Today and Plan, reminder kept aside, XP and history kept; unarchive puts it all back', () => {
  const id = add({ title: 'Archive me', reminder: '09:00' }); sh.toggleTask(id); sh.toggleTask(id); // ticked and unticked: no XP left
  const open = add({ title: 'Archive me open', reminder: '10:00' }), done = add({ title: 'Archive me done' }); sh.toggleTask(done);
  const x0 = totalXP(S().days), f0 = fifty(), r0 = doneInReport();
  assert.ok(sh.taskArchive(open)); assert.ok(sh.taskArchive(done)); assert.equal(sh.taskArchive(open), false, 'twice is a no-op');
  assert.ok(!ids(allViews()).includes(open) && !ids(allViews()).includes(done), 'not in any Plan view');
  assert.ok(!ids(sh.todayList()).includes(open) && !ids(sh.todayList()).includes(done), 'not on Today');
  assert.deepEqual(ids(views(sh.allTasks(), T).archived).slice(0, 2).sort(), [done, open].sort());
  assert.deepEqual([S().tasks[open].reminder, S().tasks[open].parkedReminder], ['', { reminder: '10:00', remindOn: '' }]);
  assert.equal(totalXP(S().days), x0, 'archiving changes no XP'); assert.equal(fifty(), f0, 'a finished task put away still counts'); assert.equal(doneInReport(), r0);
  assert.ok(sh.taskUnarchive(open)); assert.deepEqual([S().tasks[open].archived, S().tasks[open].reminder, S().tasks[open].parkedReminder], [false, '10:00', null]);
  assert.ok(ids(sh.todayList()).includes(open));
});

test('delete, undo and Recently deleted: a soft delete that can be brought back, nothing removed', () => {
  const id = add({ title: 'Delete me', reminder: '11:00' }), n0 = Object.keys(S().tasks).length;
  sh.setRank(id, 'second', T);
  assert.ok(sh.taskDelete(id)); assert.equal(sh.taskDelete(id), false, 'twice is a no-op');
  const t = S().tasks[id];
  assert.equal(Object.keys(S().tasks).length, n0, 'the record is kept');
  assert.deepEqual([t.deleted, typeof t.deletedAt, t.second, t.reminder, t.parkedReminder?.reminder], [true, 'number', false, '', '11:00']);
  assert.ok(!ids(sh.tasks()).includes(id) && !ids(allViews()).includes(id) && !ids(sh.todayList()).includes(id));
  assert.equal(views(sh.allTasks(), T).deleted[0].id, id, 'newest first in Recently deleted');
  assert.ok(sh.taskRestore(id), 'Undo / Bring back'); assert.equal(sh.taskRestore(id), false);
  assert.deepEqual([S().tasks[id].deleted, S().tasks[id].reminder, S().tasks[id].parkedReminder], [false, '11:00', null]);
  assert.ok(ids(sh.todayList()).includes(id));
  // An archived task deleted and brought back goes back to the Archive.
  sh.taskArchive(id); sh.taskDelete(id); sh.taskRestore(id); assert.deepEqual([S().tasks[id].archived, S().tasks[id].deleted], [true, false]);
  assert.equal(S().tasks[id].parkedReminder.reminder, '11:00', 'still kept aside while archived');
  // A deleted task can't be ticked.
  const d = add({ title: 'Deleted, then tapped' }); sh.taskDelete(d); const x0 = totalXP(S().days); sh.toggleTask(d); assert.deepEqual([S().tasks[d].done, totalXP(S().days)], [false, x0]);
});

test('the confirmation: Delete asks first and says what happens to XP, reminder and project; Undo restores', () => {
  const src = readFileSync(new URL('../../js/flows/taskmenu.js', import.meta.url), 'utf8');
  assert.match(src, /delete: \(\) => confirmDelete\(id\)/, 'the menu asks first');
  assert.match(src, /data-confirm-delete>Delete task</); assert.match(src, /is taken back, and given back if you restore it/);
  assert.match(src, /toast\('Task deleted', \{ label: 'Undo', run: \(\) => \{ if \(taskRestore\(id\)\)/);
  const pl = readFileSync(new URL('../../js/screens/plan.js', import.meta.url), 'utf8');
  assert.match(pl, /delete: el => confirmDelete\(el\.dataset\.id\)/, 'Delete from the Archive asks first too');
  assert.doesNotMatch(src + pl, /delete st\.tasks|delete S\.tasks|tasks\[[^\]]+\] = undefined/, 'no task record is ever removed');
});

test('XP: tick, delete, restore gives the 10 XP back exactly once, on the day it was earned', () => {
  const id = add({ title: 'XP check', area: 'body' }), a = 'body', x0 = xp(T, a);
  sh.toggleTask(id); assert.equal(xp(T, a), x0 + 10);
  sh.taskDelete(id); assert.equal(xp(T, a), x0, 'deleting takes it back'); assert.deepEqual(S().tasks[id].deletedXp, { date: T, area: a, n: 10 });
  sh.taskDelete(id); assert.equal(xp(T, a), x0, 'a second delete takes nothing more');
  sh.taskRestore(id); assert.equal(xp(T, a), x0 + 10, 'restoring gives it back'); assert.equal(S().tasks[id].deletedXp, null);
  sh.taskRestore(id); assert.equal(xp(T, a), x0 + 10, 'a second restore gives nothing more');
  sh.toggleTask(id); assert.equal(xp(T, a), x0, 'unticking afterwards still balances');
  // Done on an earlier day: the XP comes off that day, not today.
  const old = add({ title: 'Done two days ago', area: 'mind' }), D = addDays(T, -2);
  st.update(s => { Object.assign(s.tasks[old], { done: true, doneDate: D, status: 'done' }); sh.xpAdd(s.days[D] ||= sh.newDay(D), 'mind', 10); });
  const d0 = xp(D, 'mind'), t0 = xp(T, 'mind'); sh.taskDelete(old); assert.deepEqual([xp(D, 'mind'), xp(T, 'mind')], [d0 - 10, t0]);
  sh.taskRestore(old); assert.deepEqual([xp(D, 'mind'), xp(T, 'mind')], [d0, t0]);
  // An open task deleted and restored: no XP either way.
  const o = add({ title: 'Never done' }), all0 = totalXP(S().days); sh.taskDelete(o); sh.taskRestore(o); assert.equal(totalXP(S().days), all0);
  // Archiving a done task keeps its XP.
  const ar = add({ title: 'Archive done' }); sh.toggleTask(ar); const all1 = totalXP(S().days); sh.taskArchive(ar); assert.equal(totalXP(S().days), all1);
});

test('a deleted task is left out of Today, Plan, badges, reports, insights, suggestions and reminders', () => {
  const id = add({ title: 'Left out everywhere', reminder: '09:00', project: 'p1' }), id2 = add({ title: 'Done and deleted' }); sh.toggleTask(id2);
  const f0 = fifty(), r0 = doneInReport(), p0 = projectProgress(sh.tasks(), 'p1');
  st.update(s => { s.tasks[id].reminded = T; }); assert.ok(activeReminders(S(), T).some(t => t.id === id));
  st.update(s => { s.tasks[id].reminded = null; }); assert.ok(dueReminders(S(), T, 9 * 60 + 1).some(t => t.id === id), 'due before the delete');
  sh.taskDelete(id); sh.taskDelete(id2);
  assert.ok(!dueReminders(S(), T, 9 * 60 + 1).some(t => t.id === id), 'no reminder'); st.update(s => { s.tasks[id].reminded = T; });
  assert.ok(!activeReminders(S(), T).some(t => t.id === id), 'no reminder banner');
  assert.ok(!ids(sh.todayList()).includes(id) && !ids(allViews()).includes(id2));
  assert.notEqual(fifty(), f0, 'the badge counts one task fewer'); assert.equal(doneInReport(), r0 - 1, 'the report counts one task fewer');
  assert.equal(projectProgress(sh.tasks(), 'p1').total, p0.total - 1, 'the project counts one task fewer');
  assert.ok(!buildSuggestions(S(), T, {}).some(x => x.taskId === id || x.taskId === id2), 'never suggested');
  const od = []; for (let i = 0; i < 6; i++) od.push(add({ title: 'Old overdue ' + i, date: addDays(T, -3), area: 'money' }));
  assert.match(insight('overdue-area')?.title || '', /money tasks/, 'the insight shows while they exist');
  od.forEach(sh.taskDelete); assert.doesNotMatch(insight('overdue-area')?.title || '', /money tasks/, 'deleted overdue tasks make no insight');
  const html = plan.render(S(), { rest: ['today'] }); assert.ok(!html.includes('Left out everywhere'));
  const bin = plan.render(S(), { rest: ['deleted'] }); assert.ok(bin.includes('Left out everywhere') && bin.includes(`data-act="undelete" data-id="${id}"`));
  assert.ok(bin.includes('10 XP comes back with it'), 'says the done one brings its XP back');
  sh.taskRestore(id); sh.taskRestore(id2); assert.equal(fifty(), f0); assert.equal(doneInReport(), r0);
});

test('reminder sender (push/index.ts): never sends for a deleted or archived task, with or without the server update', () => {
  const src = readFileSync(new URL('../../../push/index.ts', import.meta.url), 'utf8'), core = src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end'));
  const NEW = new Function(core + '; return { dueFor };')();
  // The rule as it is before this change: it knows nothing of deleted or archived.
  const before = core.replace('t.deleted || t.archived || ', ''); assert.notEqual(before, core);
  const OLD = new Function(before + '; return { dueFor };')();
  const now = { date: '2027-01-20', mins: 9 * 60 + 2, dow: 3 }, docs = tasks => ({ settings: { reminders: { check: { on: false } } }, days: {}, ice: {}, months: {}, tasks });
  // Records as the app saves them: the deleted and archived ones have their reminder kept aside.
  const s = { tasks: { a: { title: 'Kept', date: '2027-01-20', reminder: '09:00' }, b: { title: 'Gone', date: '2027-01-20', reminder: '09:00' }, c: { title: 'Put away', date: '2027-01-20', reminder: '09:00' } }, days: {}, projects: {} };
  ops.deleteTask(s, 'b'); ops.archiveTask(s, 'c');
  for (const core of [NEW, OLD]) assert.deepEqual(core.dueFor(docs(s.tasks), now).map(x => x.key), ['task:2027-01-20:a']);
  // A record with the flag but its reminder still set (e.g. written by some other copy) is skipped by the updated sender.
  assert.deepEqual(NEW.dueFor(docs({ x: { title: 'x', date: '2027-01-20', reminder: '09:00', deleted: true }, y: { title: 'y', date: '2027-01-20', reminder: '09:00', archived: true } }), now), []);
});

test('projects: deleted tasks and archived unfinished ones leave the count; a finished task put away still counts', () => {
  const s = { days: {}, projects: { px: { name: 'Made-up project' } }, tasks: {} }, mk = (id, o) => { s.tasks[id] = { title: id, project: 'px', date: T, ...o }; };
  mk('a', { done: true, doneDate: T }); mk('b', {}); mk('c', {}); mk('d', { done: true, doneDate: T });
  const P = () => projectProgress(Object.entries(s.tasks).map(([id, t]) => ({ id, ...t })), 'px');
  assert.deepEqual([P().done, P().total], [2, 4]);
  ops.deleteTask(s, 'b'); assert.deepEqual([P().done, P().total], [2, 3]);
  ops.archiveTask(s, 'c'); assert.deepEqual([P().done, P().total], [2, 2]);
  ops.archiveTask(s, 'd'); assert.deepEqual([P().done, P().total], [2, 2], 'finished and archived still counts');
  ops.deleteTask(s, 'a'); assert.deepEqual([P().done, P().total], [1, 1]);
  ops.restoreTask(s, 'a'); ops.restoreTask(s, 'b'); ops.unarchiveTask(s, 'c'); assert.deepEqual([P().done, P().total], [2, 4]);
});

test('career preparation: a deleted step task no longer counts as done, and the step can be added to Plan again', () => {
  const s = { days: {}, tasks: {}, careerPrep: {} }, k = prepTaskId('erp', 0);
  assert.ok(prepTask(s, 'erp', 0, T)); s.tasks[k].done = true; s.tasks[k].doneDate = T; assert.equal(stepDone(s, 'erp', 0), true);
  ops.deleteTask(s, k); assert.equal(stepDone(s, 'erp', 0), false);
  assert.ok(prepTask(s, 'erp', 0, addDays(T, 1)), 'added again'); assert.equal(s.tasks[k].deleted, undefined);
});

test('two devices: a delete syncs through the normal merge, an edit made meanwhile on the other device is kept', () => {
  const base = { title: 'Shared', date: T, reminder: '09:00', done: false };
  const a = structuredClone(base), st1 = { tasks: { x: a }, days: {} }; ops.deleteTask(st1, 'x', 1000);
  const b = { ...base, title: 'Shared, renamed on the laptop' };
  const m = merge(base, a, b);
  assert.deepEqual(m.clash, []); assert.equal(m.data.deleted, true); assert.equal(m.data.title, 'Shared, renamed on the laptop'); assert.equal(m.data.reminder, '');
  const m2 = merge(base, b, a); assert.deepEqual([m2.data.deleted, m2.data.title, m2.clash], [true, 'Shared, renamed on the laptop', []], 'either order');
  // Restored on the other device later: the restore wins over the old deleted copy.
  const r = structuredClone(m.data), st2 = { tasks: { x: r }, days: {} }; ops.restoreTask(st2, 'x', 2000);
  assert.deepEqual([merge(m.data, m.data, r).data.deleted, merge(m.data, m.data, r).data.reminder], [false, '09:00']);
});

test('two devices on one account (the sync engine and the stand-in account): delete on the phone, the laptop sees it, restore on the laptop, the phone sees that', async () => {
  const idb = new IDBFactory(), srv = await demoServer(idb, 'tm-server');
  const dev = async n => createSync({ db: await openStore(idb, 'tm-' + n), transport: srv });
  const phone = await dev('phone'), laptop = await dev('laptop');
  const task = { title: 'Synced task', date: T, done: true, doneDate: T, area: 'mind', reminder: '09:00' }, day = { date: T, xp: { mind: 10 } };
  await phone.put('tasks', 'z', task); await phone.put('days', T, day); await phone.flush(); await laptop.pull();
  // Phone deletes: the task and the day's XP change together.
  const s = { tasks: { z: structuredClone(task) }, days: { [T]: structuredClone(day) } }; ops.deleteTask(s, 'z');
  await phone.put('tasks', 'z', s.tasks.z); await phone.put('days', T, s.days[T]); await phone.flush(); await laptop.pull();
  const lt = (await laptop.read('tasks', 'z')).data, ld = (await laptop.read('days', T)).data;
  assert.deepEqual([lt.deleted, lt.reminder, ld.xp.mind], [true, '', 0], 'the laptop has the delete and the XP taken back');
  assert.equal((await laptop.list('tasks')).length, 1, 'the record is still there, only marked');
  // Laptop restores.
  const s2 = { tasks: { z: structuredClone(lt) }, days: { [T]: structuredClone(ld) } }; ops.restoreTask(s2, 'z');
  await laptop.put('tasks', 'z', s2.tasks.z); await laptop.put('days', T, s2.days[T]); await laptop.flush(); await phone.pull();
  const pt = (await phone.read('tasks', 'z')).data, pd = (await phone.read('days', T)).data;
  assert.deepEqual([pt.deleted, pt.reminder, pd.xp.mind], [false, '09:00', 10], 'back on the phone with its XP, once');
  assert.deepEqual([(await phone.conflicts()).length, (await laptop.conflicts()).length], [0, 0]);
  phone.stop(); laptop.stop(); srv.close();
});

test('the app: a delete made on another device is pulled in and the task leaves Today', async () => {
  const id = add({ title: 'Deleted elsewhere' }); await st.settle(); assert.ok(ids(sh.todayList()).includes(id));
  await st.otherDeviceChange('tasks', id, d => { ops.deleteTask({ tasks: { [id]: d }, days: {} }, id); return d; });
  assert.equal(S().tasks[id].deleted, true); assert.ok(!ids(sh.todayList()).includes(id));
  await st.settle(); assert.equal(st.sync.queued, 0);
});

test('the offline copy lists the two new files, with a new cache name', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /"\.\/js\/flows\/taskmenu\.js"/); assert.match(sw, /"\.\/js\/calc\/taskops\.js"/); assert.ok(+sw.match(/l27v2-preview-(\d+)/)[1] >= 21, 'cache name moved on');
});

test('offline: a delete made with no connection waits on the phone and reaches the laptop once the phone is back online', async () => {
  let net = 'online';
  const idb = new IDBFactory(), srv = await demoServer(idb, 'tm-off', { net: () => net });
  const dev = async n => createSync({ db: await openStore(idb, 'tmo-' + n), transport: srv });
  const phone = await dev('phone'), laptop = await dev('laptop');
  const task = { title: 'Offline task', date: T, reminder: '08:00' };
  await phone.put('tasks', 'o', task); await phone.flush(); await laptop.pull();
  net = 'offline';
  const s = { tasks: { o: structuredClone(task) }, days: {} }; ops.deleteTask(s, 'o');
  await phone.put('tasks', 'o', s.tasks.o); await phone.flush().catch(() => {});
  assert.equal((await phone.read('tasks', 'o')).data.deleted, true, 'deleted on the phone at once');
  assert.notEqual((await laptop.read('tasks', 'o')).data.deleted, true, 'not yet on the laptop');
  net = 'online'; await phone.flush(); await laptop.pull();
  const lt = (await laptop.read('tasks', 'o')).data;
  assert.deepEqual([lt.deleted, lt.reminder, lt.parkedReminder.reminder], [true, '', '08:00']);
  assert.equal((await laptop.list('tasks')).length, 1);
  phone.stop(); laptop.stop(); srv.close();
});

test('restore on two devices at the same time: one task, its XP once, no duplicate and nothing to review', async () => {
  const idb = new IDBFactory(), srv = await demoServer(idb, 'tm-both');
  const dev = async n => createSync({ db: await openStore(idb, 'tmb-' + n), transport: srv });
  const a = await dev('a'), b = await dev('b');
  const s0 = { tasks: { r: { title: 'Restored twice', date: T, done: true, doneDate: T, area: 'mind', reminder: '09:00' } }, days: { [T]: { date: T, xp: { mind: 10 } } } };
  ops.deleteTask(s0, 'r');
  await a.put('tasks', 'r', s0.tasks.r); await a.put('days', T, s0.days[T]); await a.flush(); await b.pull();
  for (const d of [a, b]) { const s = { tasks: { r: (await d.read('tasks', 'r')).data }, days: { [T]: (await d.read('days', T)).data } }; ops.restoreTask(s, 'r'); await d.put('tasks', 'r', s.tasks.r); await d.put('days', T, s.days[T]); }
  await a.flush(); await b.flush(); await a.pull(); await b.pull();
  for (const d of [a, b]) {
    assert.equal((await d.list('tasks')).length, 1, 'one task, not two');
    const t = (await d.read('tasks', 'r')).data, day = (await d.read('days', T)).data;
    assert.deepEqual([t.deleted, t.reminder, day.xp.mind], [false, '09:00', 10], 'XP back once, not 20');
  }
  a.stop(); b.stop(); srv.close();
});

test('no permanent delete anywhere: the app never removes a task record, and Recently deleted only brings back', () => {
  const src = f => readFileSync(new URL('../../js/' + f, import.meta.url), 'utf8');
  for (const f of ['screens/plan.js', 'screens/shared.js', 'flows/taskmenu.js', 'flows/taskform.js', 'calc/taskops.js', 'core/store.js'])
    assert.doesNotMatch(src(f), /remove:\s*true|delete\s+(s|st|state)\.tasks\[|Delete forever|Empty (the )?bin|permanently/i, f);
  const bin = plan.render(S(), { rest: ['deleted'] });
  assert.doesNotMatch(bin, /data-act="(purge|destroy|forever|empty)/);
});

test('in-app reminders: a deleted or archived record never shows, even with its time still set; restored ones do', () => {
  const s = { tasks: { d: { title: 'd', date: T, reminder: '00:00', deleted: true }, a: { title: 'a', date: T, reminder: '00:00', archived: true }, k: { title: 'k', date: T, reminder: '00:00' } } };
  assert.deepEqual(dueReminders(s, T, 23 * 60).map(t => t.id), ['k']);
  const s2 = { days: {}, projects: {}, tasks: { r: { title: 'r', date: T, reminder: '00:00' } } };
  ops.deleteTask(s2, 'r'); assert.deepEqual(dueReminders(s2, T, 23 * 60), []);
  ops.restoreTask(s2, 'r'); assert.deepEqual(dueReminders(s2, T, 23 * 60).map(t => t.id), ['r']);
});

test('priority: Undo or Bring back makes a task the main or secondary priority again, only if that place is still free', () => {
  const s = { days: {}, projects: {}, tasks: { m: { title: 'm', date: T, main: true }, a: { title: 'a', date: T, second: true }, b: { title: 'b', date: T, second: true } } };
  ops.deleteTask(s, 'm'); ops.deleteTask(s, 'a');
  assert.deepEqual([s.tasks.m.main, s.tasks.a.second, s.tasks.m.parkedRank, s.tasks.a.parkedRank], [false, false, 'main', 'second']);
  ops.restoreTask(s, 'm'); ops.restoreTask(s, 'a');
  assert.deepEqual([s.tasks.m.main, s.tasks.a.second, s.tasks.m.parkedRank, s.tasks.a.parkedRank], [true, true, null, null], 'back as they were');
  // Taken meanwhile: the task comes back as an ordinary one and pushes nothing out.
  ops.deleteTask(s, 'm'); s.tasks.n = { title: 'n', date: T, main: true }; ops.deleteTask(s, 'b'); s.tasks.c = { title: 'c', date: T, second: true };
  ops.restoreTask(s, 'm'); ops.restoreTask(s, 'b');
  assert.deepEqual([s.tasks.m.main, s.tasks.n.main], [false, true], 'the new main stays');
  assert.equal(Object.values(s.tasks).filter(t => t.second).length, 2, 'never more than two secondary');
  // Archived, deleted, brought back to the Archive, then taken out: remembered the whole way.
  s.tasks.z = { title: 'z', date: addDays(T, 1), second: true }; ops.archiveTask(s, 'z'); ops.deleteTask(s, 'z'); ops.restoreTask(s, 'z');
  assert.deepEqual([s.tasks.z.archived, s.tasks.z.second, s.tasks.z.parkedRank], [true, false, 'second']);
  ops.unarchiveTask(s, 'z'); assert.deepEqual([s.tasks.z.second, s.tasks.z.parkedRank], [true, null]);
  // A done task brought back keeps its XP rule and takes no rank.
  s.tasks.d = { title: 'd', date: T, second: true, done: true, doneDate: T }; ops.deleteTask(s, 'd'); ops.restoreTask(s, 'd'); assert.equal(s.tasks.d.second, false);
});
