// Store tests: the preview's data on the real sync engine, with IndexedDB stood in by fake-indexeddb.
import { IDBFactory } from 'fake-indexeddb';
import * as st from '../../js/core/store.js';
import { today } from '../../js/core/time.js';
let pass = 0, fail = 0;
const test = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || 'not equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
const T = today();
const open = (idb, net = 'online') => st.boot({ idb, delay: 0, net, lock: f => f(), noChannel: true, noTimers: true });

await test('First start fills the store with the sample data, already in sync', async () => {
  const idb = new IDBFactory(); await open(idb); const S = st.state();
  ok(Object.keys(S.days).length > 60 && Object.keys(S.tasks).length > 10 && S.settings.countdown, 'sample data'); await st.settle(); eq(st.sync.queued, 0); await st.close();
});
await test('A change survives closing and reopening the app', async () => {
  const idb = new IDBFactory(); await open(idb);
  st.update(S => { S.tasks.t2.title = 'Read 25 pages'; S.days[T].water = 7; }); await st.settle(); await st.close();
  await open(idb); eq(st.state().tasks.t2.title, 'Read 25 pages'); eq(st.state().days[T].water, 7); eq(st.sync.queued, 0); await st.close();
});
await test('Offline: changes wait in the outbox, survive a restart, then are sent once', async () => {
  const idb = new IDBFactory(); await open(idb); await st.setNet('offline');
  st.update(S => { S.days[T].water = 3; }); st.update(S => { S.tasks.t4.done = true; }); await st.settle();
  eq(st.sync.queued, 2, 'two waiting'); eq(st.sync.state, 'offline'); await st.close();
  await open(idb, 'offline'); eq(st.sync.queued, 2, 'still waiting after restart'); eq(st.state().days[T].water, 3);
  await st.setNet('online'); await st.settle(); eq(st.sync.queued, 0, 'sent'); eq(st.sync.state, 'saved'); await st.close();
  await open(idb); eq(st.state().tasks.t4.done, true); await st.close();
});
await test('A sync error keeps changes and says why', async () => {
  const idb = new IDBFactory(); await open(idb); await st.setNet('error'); st.update(S => { S.days[T].water = 1; }); await st.settle();
  eq(st.sync.state, 'error'); ok(/could not be reached/.test(st.sync.error), st.sync.error); await st.setNet('online'); eq(st.sync.queued, 0); await st.close();
});
await test('Two devices change the same day: lists combine, the clash is kept for review, nothing lost', async () => {
  const idb = new IDBFactory(); await open(idb); const w0 = st.state().days[T].water || 0, sp0 = st.state().days[T].spends.length;
  await st.makeConflict(T); await st.settle(); await new Promise(r => setTimeout(r, 30)); await st.settle();
  const d = st.state().days[T]; eq(d.spends.length, sp0 + 1, 'other device spend kept'); eq(d.water, w0 + 2, 'account value shows');
  const c = await st.conflictList(); eq(c.length, 1); eq(c[0].fields, ['water']); eq(c[0].device.water, w0 + 1, 'device value kept');
  await st.resolveConflict(c[0].op_id, 'device'); await st.settle(); eq(st.state().days[T].water, w0 + 1); eq((await st.conflictList()).length, 0); eq(st.sync.queued, 0); await st.close();
});
await test('Another device\u2019s change is pulled in', async () => {
  const idb = new IDBFactory(); await open(idb); await st.otherDeviceChange('tasks', 't9', t => ({ ...t, title: 'Clean the desk and shelf' })); eq(st.state().tasks.t9.title, 'Clean the desk and shelf'); await st.close();
});
await test('Restore: preview by record, older ones can be picked, newer ones are never replaced unless ticked', async () => {
  const idb = new IDBFactory(); await open(idb); await st.settle();
  const file = st.exportDemo(), b = JSON.parse(file); b.saved = new Date(Date.now() + 5).toISOString(); const text = JSON.stringify(b);
  await new Promise(r => setTimeout(r, 20));
  st.update(S => { S.tasks.t2.title = 'Changed after the backup'; delete S.tasks.t11; S.tasks.tNew = { title: 'Only here', date: T }; }); await st.settle();
  const p = await st.restorePreview(text); ok(p.ok, p.reason);
  const by = k => p.rows.find(r => r.key === k);
  eq(by('tasks/t11').status, 'missing'); eq(by('tasks/t2').status, 'newer'); eq(by('tasks/tNew').status, 'extra'); eq(by('tasks/t3').status, 'same');
  const r1 = await st.restoreSelected(p, p.rows, new Set(['tasks/t11', 'tasks/t2']), new Set());
  eq(r1.restored, 1, 'only the missing one'); eq(r1.skipped, ['tasks/t2']); eq(st.state().tasks.t2.title, 'Changed after the backup', 'newer change kept'); ok(st.state().tasks.t11, 'missing one back'); ok(st.state().tasks.tNew, 'extra kept');
  const cs = await st.copies(); ok(cs.length === 1 && JSON.parse(cs[0].text).data.tasks.tNew, 'a copy was made before restoring');
  const r2 = await st.restoreSelected(p, p.rows, new Set(['tasks/t2']), new Set(['tasks/t2'])); eq(r2.restored, 1); eq(st.state().tasks.t2.title, '20 minutes reading'); await st.close();
});
await test('A bad or undated backup is refused before anything changes', async () => {
  const idb = new IDBFactory(); await open(idb); ok(!(await st.restorePreview('nope')).ok); const b = JSON.parse(st.exportDemo()); delete b.saved; ok(!(await st.restorePreview(JSON.stringify(b))).ok); await st.close();
});
await test('Starting the demo again empties only the preview databases', async () => {
  const idb = new IDBFactory(); await open(idb); st.update(S => { S.tasks.t2.title = 'x'; }); await st.settle(); await st.resetDemo(); eq(st.state().tasks.t2.title, '20 minutes reading'); await st.close();
});
console.log(`\n${pass} of ${pass + fail} passed`); process.exit(fail ? 1 : 0);
