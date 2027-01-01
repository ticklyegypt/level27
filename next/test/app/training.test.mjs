// Phase 5 (Body) and the Phase 4 decisions, tested without a browser through the real store (fake IndexedDB).
import { IDBFactory } from 'fake-indexeddb';
globalThis.addEventListener = () => {}; globalThis.location = { hash: '#/body' };
globalThis.document = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const st = await import('../../js/core/store.js');
const { today, addDays, dow } = await import('../../js/core/time.js');
const TR = await import('../../js/calc/training.js');
const { buildSuggestions } = await import('../../js/calc/suggestions.js');
const { dueReminders } = await import('../../js/core/reminders.js');
const { newTask } = await import('../../js/screens/shared.js');
const body = await import('../../js/screens/body.js');
const { figure, hasFigure } = await import('../../js/ui/figures.js');
let pass = 0, fail = 0;
const test = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || 'not equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
const T = today(); await st.boot({ idb: new IDBFactory(), delay: 0, lock: f => f(), noChannel: true, noTimers: true });
const S = () => st.state(), long = x => (S().settings.longDays || []).includes(dow(x));
// A finished session on a day, for the tests. sets: values per exercise.
const fake = (date, key, o = {}) => { const p = TR.planSession(S(), key); p.ex.forEach(e => { e.sets = Array.from({ length: e.planned }, () => ({ v: o.v ?? e.hi })); e.tech = o.tech ?? 'good'; e.status = 'completed'; });
  st.update(s => { (s.sessions ||= {})['f' + date + key] = { date, key, name: p.name, stage: TR.training(s).stage, status: o.status || 'done', startedAt: 1, endedAt: 1 + 30 * 60000, pausedMs: 0, ex: p.ex, feel: { effort: o.effort ?? 7, pain: !!o.pain } }; }); };

await test('Phase 4 decision 2: three ideas on a long day, six on other days', () => {
  eq(buildSuggestions(S(), T, { long: true }).length, 3); eq(buildSuggestions(S(), T, { long: false }).length, 6); });
await test('Phase 4 decision 3: a task with no due day reminds on the day and time you picked', () => {
  const id = newTask({ title: 'Call the gym', date: null, reminder: '00:00', remindOn: T }); ok(!S().tasks[id].date);
  ok(dueReminders(S(), T, 1).some(x => x.id === id), 'fires on its reminder day'); ok(!dueReminders(S(), addDays(T, -1), 1).some(x => x.id === id), 'not on another day'); });
await test('The program is off until medical clearance is recorded', () => {
  ok(!TR.programOn(S()), 'off in the sample data'); ok(body.render(S(), { rest: [] }).includes('Training program is off'), 'Body shows the gate');
  ok(!body.render(S(), { rest: [] }).includes('data-act="start"'), 'no way to start a program session');
  st.update(s => { s.training = { ...TR.training(s), cleared: { date: T, by: 'Clinic', limits: '', at: 1 } }; }); ok(TR.programOn(S()));
  ok(body.render(S(), { rest: [] }).includes('Stage 1 of 6: Foundation'), 'stage shows once cleared'); });
await test('Sessions go in order on training days, with a day between strength sessions', () => {
  const up = TR.upcoming(S(), T, 4, long); eq(up.map(u => u.key), ['A', 'B', 'A', 'B'], 'Foundation order');
  ok(up.every(u => S().training.days.includes(dow(u.date)) || TR.training(S()).days.includes(dow(u.date))), 'on training days');
  for (let i = 1; i < up.length; i++) ok(up[i].date > addDays(up[i - 1].date, 1) || !TR.SESSIONS[up[i].key].strength, 'a recovery day between strength sessions'); });
await test('A missed session stays next and nothing is doubled', () => {
  const a = TR.upcoming(S(), T, 1, long)[0], later = TR.upcoming(S(), addDays(T, 7), 1, long)[0];
  eq(later.key, a.key, 'still the same session a week later'); const two = TR.upcoming(S(), addDays(T, 7), 3, long); ok(new Set(two.map(u => u.date)).size === two.length, 'one a day'); });
await test('Moving a session keeps recovery time: a day right after strength is refused', () => {
  fake(addDays(T, -1), 'A'); const f = TR.fits(S(), 'B', T, { T, long }); ok(!f.ok && /Leave a day/.test(f.why), f.why);
  ok(TR.fits(S(), 'B', addDays(T, 1), { T, long, ignoreDay: true }).ok, 'two days later is fine');
  ok(!TR.fits(S(), 'A', addDays(T, -1), { T, long }).ok, 'not on a day that passed'); });
await test('Readiness: poor sleep and a demanding day give a lighter or rest day; a warning sign means stop', () => {
  eq(TR.readiness({ sleep: 7.5, energy: 'fresh' }).advice, 'full'); eq(TR.readiness({ sleep: 5.5, demanding: true }).advice, 'light');
  eq(TR.readiness({ sleep: 4.5, energy: 'very' }).advice, 'rest'); eq(TR.readiness({ sleep: 8, symptoms: [0] }).advice, 'stop'); });
await test('A lighter version has one set fewer and keeps the same movements', () => {
  const a = TR.planSession(S(), 'A'), l = TR.planSession(S(), 'A', { light: true });
  eq(l.ex.map(e => e.id), a.ex.map(e => e.id)); ok(l.ex.every((e, i) => e.planned === Math.max(1, a.ex[i].planned - 1))); });
await test('Harder version is only suggested after the top of the range twice, and never applied by itself', () => {
  const lvl0 = TR.training(S()).levels.push; eq(TR.slotAdvice(S(), 'push'), null, 'one session is not enough');
  fake(addDays(T, -4), 'A'); const a = TR.slotAdvice(S(), 'push'); ok(a && a.dir === 1, JSON.stringify(a)); eq(TR.training(S()).levels.push, lvl0, 'level unchanged until you choose'); });
await test('Pain or poor technique suggests an easier version', () => { fake(addDays(T, -6), 'B', { pain: true }); fake(addDays(T, -3), 'B'); const a = TR.slotAdvice(S(), 'bar'); ok(!a || a.dir !== 1, 'no harder step after pain'); });
await test('Moving to the next stage waits for the checks', () => { const c = TR.stageChecks(S(), T); ok(!c.ready, 'not after 4 sessions'); ok(c.checks.find(k => k.k === 'recovery').ok === false, 'pain in the last two weeks is noted'); });
await test('Partial and unfinished sessions count without any penalty', () => { fake(addDays(T, -10), 'A', { status: 'partial' }); ok(TR.doneSessions(S()).some(x => x.status === 'partial'), 'a partial session counts as done work'); ok(TR.stageChecks(S(), T).checks[0].have.startsWith('5'), 'and counts toward the stage'); });
await test('History and charts: best set per session, planned and done sets, minutes', () => {
  const ser = TR.slotSeries(S(), 'push'); ok(ser.length >= 3 && ser.some(p => p.v1), 'old push-up records are included');
  const x = TR.doneSessions(S()).find(y => y.key === 'A'); ok(TR.setsPlanned(x) > 0 && TR.setsDone(x) === TR.setsPlanned(x)); eq(TR.duration(x), 30);
  const h = body.render(S(), { rest: [] }); ok(h.includes('Progress') && h.includes('Session A'), 'history shows sessions'); });
await test('Every exercise has a drawing, a how-to and at least one cue', () => {
  for (const [id, e] of Object.entries(TR.EX)) { ok(hasFigure(id), 'no drawing: ' + id); ok(e.how && e.cues.length, 'no how-to: ' + id); ok(figure(id, e.name, e.kind).includes('<svg'), id); }
  for (const s of Object.values(TR.SLOTS)) for (const id of s.ladder) ok(TR.EX[id], 'missing ' + id); });
await test('Six stages, each with its own aim, dose and checks', () => { eq(TR.STAGES.map(s => s.name), ['Foundation', 'Consistency', 'Endurance', 'Strength', 'Movement technique', 'Performance review']); ok(TR.STAGES.every(s => s.sets >= 1 && s.reps[0] <= s.reps[1] && s.rest >= 60)); });
await test('Sessions are kept through the sync engine like everything else', async () => { await st.settle(); eq((await st.pending()).length, 0); ok(Object.keys(S().sessions).length >= 5); });
console.log(`\n${pass} of ${pass + fail} passed`); process.exit(fail ? 1 : 0);
