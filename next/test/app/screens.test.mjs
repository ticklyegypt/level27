// Today and Plan, tested without a browser: the logic through the real store (fake IndexedDB), and every screen
// rendered to HTML on the sample data to check it builds and shows what the V2 spec asks for.
import { IDBFactory } from 'fake-indexeddb';
// A fixed Friday at noon in Cairo, so the checks don't depend on the day they run (see pinClock in js/core/time.js).
globalThis.sessionStorage = { getItem: k => k === 'l27-test-clock' ? String(Date.parse('2027-01-01T10:00:00Z')) : null, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {}; globalThis.location = { hash: '#/today' };
globalThis.document = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const st = await import('../../js/core/store.js');
const { today, addDays, dow } = await import('../../js/core/time.js');
const { views, priorities, filterTasks, groupBy } = await import('../../js/calc/plan.js');
const { buildSuggestions } = await import('../../js/calc/suggestions.js');
const { daySummary, summaryLine } = await import('../../js/calc/daysum.js');
const { setRank, newTask, toggleTask, todayList, tasks } = await import('../../js/screens/shared.js');
const { dueReminders } = await import('../../js/core/reminders.js');
const { weekStart, weekSummary } = await import('../../js/flows/review.js');
const today_ = await import('../../js/screens/today.js'), plan = await import('../../js/screens/plan.js');
let pass = 0, fail = 0;
const test = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || 'not equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
const T = today(); await st.boot({ idb: new IDBFactory(), delay: 0, lock: f => f(), noChannel: true, noTimers: true });
const S = () => st.state();

await test('Plan views: today, tomorrow, upcoming, overdue, completed, inbox', () => {
  const V = views(tasks(), T);
  ok(V.today.some(t => t.id === 't5') && V.overdue.some(t => t.id === 't5'), 'overdue task rolls over to today and shows in Overdue');
  ok(V.tomorrow.some(t => t.id === 't7'), 'tomorrow'); ok(V.upcoming.every(t => t.date > addDays(T, 1)) && V.upcoming.some(t => t.id === 't9'), 'upcoming after tomorrow');
  ok(V.completed[0].doneDate >= V.completed.at(-1).doneDate, 'completed newest first'); ok(V.inbox.every(t => !t.date) && V.inbox.length === 2, 'inbox');
  ok(!V.overdue.some(t => t.done), 'done tasks are never overdue');
});
await test('Personal, Work and search filters', () => { const w = filterTasks(tasks(), { space: 'work' }); ok(w.length && w.every(t => t.space === 'work')); eq(filterTasks(tasks(), { q: 'DENTIST' }).map(t => t.id), ['t6']); });
await test('One main and two secondary priorities; changing them deletes nothing', async () => {
  const n0 = Object.keys(S().tasks).length;
  setRank('t2', 'main'); let P = priorities(todayList()); eq(P.main.id, 't2'); ok(!S().tasks.t1.main && S().tasks.t1.second, 'old main becomes secondary');
  setRank('t4', 'second'); setRank('t5', 'second'); P = priorities(todayList()); eq(P.second.length, 2); ok(P.second.some(t => t.id === 't5') && P.second.some(t => t.id === 't4'), 'newest two secondary');
  setRank('t4', ''); P = priorities(todayList()); ok(!P.second.some(t => t.id === 't4')); eq(Object.keys(S().tasks).length, n0, 'no task deleted'); await st.settle();
});
await test('Picking a priority from the Inbox gives it today\u2019s date', () => { setRank('t10', 'second'); eq(S().tasks.t10.date, T); });
await test('New task with every field; a reminder fires once on its day', async () => {
  const id = newTask({ title: 'Pay the internet bill', description: 'Before 5', date: T, area: 'money', space: 'personal', priority: 'high', status: 'doing', project: 'p2', reminder: '00:00' });
  const t = S().tasks[id]; eq([t.area, t.priority, t.status, t.project, t.reminder], ['money', 'high', 'doing', 'p2', '00:00']);
  eq(dueReminders(S(), T, 1).map(x => x.id), [id]); st.update(s => { s.tasks[id].reminded = T; }); eq(dueReminders(S(), T, 1).length, 0, 'not twice');
});
await test('Ticking a task sets its completion date and XP; un-ticking takes the XP back', () => {
  const x0 = S().days[T].xp.mind || 0; toggleTask('t2'); ok(S().tasks.t2.done && S().tasks.t2.doneDate === T); eq(S().days[T].xp.mind, x0 + 10); toggleTask('t2'); eq(S().days[T].xp.mind, x0); ok(!S().tasks.t2.doneDate);
});
await test('Six ideas, stable for the same seed, different ones on refresh', () => {
  const a = buildSuggestions(S(), T, { seed: 0 }), b = buildSuggestions(S(), T, { seed: 0 }), c = buildSuggestions(S(), T, { seed: 1, exclude: a.map(x => x.title) });
  eq(a.length, 6); eq(a, b, 'same list'); ok(!c.some(x => a.some(y => y.title === x.title)), 'refresh gives different ideas');
  ok(a.some(x => x.why === "This week's career step" || x.area === 'career'), 'career'); ok(a.every(x => x.title && x.area && x.why), 'each has a reason');
});
await test('Ideas draw on unfinished tasks, goals, money and the last two weeks', () => {
  const all = [0, 1, 2, 3].flatMap(seed => buildSuggestions(S(), T, { seed })).map(x => x.why).join(' | ');
  ok(/Waiting since|From your Inbox/.test(all), 'unfinished: ' + all); ok(/of your goal|Its wait is over|Due on/.test(all), 'money or goals: ' + all);
});
await test('Day summary: XP, tasks, habits, prayers, money and completion, never scolding', () => {
  const s = daySummary(S(), T, todayList()); ok(s.pc >= 0 && s.pc <= 1); eq(s.prayers, 2); ok(s.tasksTotal >= 5); ok(!/fail|bad|lazy|missed/i.test(summaryLine({ pc: 0 })), 'kind line');
});
await test('Friday review: weeks start on Saturday; summary counts the last 7 days', () => { eq(dow(weekStart(T)), 6); const w = weekSummary(S(), T); eq(w.ds.length, 7); ok(w.doneT >= 1); });
const routes = [['today', today_, []], ...['today', 'tomorrow', 'upcoming', 'overdue', 'inbox', 'completed', 'projects', 'week', 'month'].map(v => [`plan/${v}`, plan, [v]])];
for (const [name, m, rest] of routes) await test(`Screen renders: ${name}`, () => { const h = m.render(S(), { name: name.split('/')[0], rest }); ok(h.length > 500 && !/undefined|NaN|\[object Object\]/.test(h.replace(/data-[a-z-]+="[^"]*"/g, '')), 'bad text in ' + name + ': ' + (h.match(/.{40}(undefined|NaN|\[object Object\]).{40}/)?.[0] || '')); });
await test('Today shows the overview, countdown timeline, main + 2 secondary slots, tiles and six ideas', async () => {
  const h = today_.render(S(), { name: 'today', rest: [] });
  for (const s of ['Training day', 'Light day', 'LVL', 'tl-bar', 'Service days done', 'Next milestone', 'Main priority', 'Secondary priority', 'Money left', 'Steps yesterday', 'Sleep', 'Ideas for today', 'Different ideas', 'Not today', 'Prayer times']) ok(h.includes(s) || /Secondary priority/.test(s) && h.includes('chip" style="margin-inline-end:6px">'), 'missing: ' + s);
  await new Promise(r => setTimeout(r, 5)); await st.settle(); ok(S().days[T].sug?.items?.length === 6, 'ideas were fixed for the day');
  const again = today_.render(S(), { name: 'today', rest: [] }); ok(again.includes(S().days[T].sug.items[0].title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')), 'same ideas shown again');
});
await test('Everything done here was kept through the sync engine', async () => { await st.settle(); eq(st.sync.queued, 0); eq(st.sync.state, 'saved'); });
console.log(`\n${pass} of ${pass + fail} passed`); process.exit(fail ? 1 : 0);
