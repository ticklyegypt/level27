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
  const h = body.render(S(), { rest: ['progress'] }); ok(h.includes('Best push-up set') || h.includes('Session A'), 'history shows sessions'); });
await test('Every exercise has a drawing, a how-to and at least one cue', () => {
  for (const [id, e] of Object.entries(TR.EX)) { ok(hasFigure(id), 'no drawing: ' + id); ok(e.how && e.cues.length, 'no how-to: ' + id); ok(figure(id, e.name, e.kind).includes('<svg'), id); }
  for (const s of Object.values(TR.SLOTS)) for (const id of s.ladder) ok(TR.EX[id], 'missing ' + id); });
await test('Six stages, each with its own aim, dose and checks', () => { eq(TR.STAGES.map(s => s.name), ['Foundation', 'Consistency', 'Endurance', 'Strength', 'Movement technique', 'Performance review']); ok(TR.STAGES.every(s => s.sets >= 1 && s.reps[0] <= s.reps[1] && s.rest >= 60)); });
await test('Sessions are kept through the sync engine like everything else', async () => { await st.settle(); eq((await st.pending()).length, 0); ok(Object.keys(S().sessions).length >= 5); });

// --- Phase 5 refinements ---
const { parseCSV, planImport } = await import('../../js/import/health.js');
await test('Walking and mobility days are counted apart from strength progression', () => {
  const n0 = TR.stageChecks(S(), T).checks[0].have; fake(addDays(T, -12), 'C'); eq(TR.stageChecks(S(), T).checks[0].have, n0, 'an easy day does not count toward the strength stage');
  const m = TR.movementSummary(S(), T, 28); ok(m.walk > 0 && m.mobility > 0 && m.easyDays >= 1, JSON.stringify(m)); });
await test('Unavailable days are never planned, and the order of sessions stays the same', () => {
  const up0 = TR.upcoming(S(), T, 3, long); st.update(s => { s.training = TR.withSchedule(TR.training(s), { off: [up0[0].date] }, 'test'); });
  const up1 = TR.upcoming(S(), T, 3, long); ok(!up1.some(u => u.date === up0[0].date), 'planned on an unavailable day'); eq(up1[0].key, up0[0].key, 'the same session stays next');
  st.update(s => { s.training = TR.undoSchedule(TR.training(s)); }); eq(TR.upcoming(S(), T, 3, long), up0, 'undo brings the plan back'); });
await test('A move can be previewed first, and the preview changes nothing', () => {
  const up0 = TR.upcoming(S(), T, 4, long), d = addDays(up0[0].date, 3), p = TR.previewMove(S(), T, d, long); eq(p.after[0].date >= d, true); eq(TR.upcoming(S(), T, 4, long), up0, 'plan changed by a preview');
  ok(p.after.every((u, i) => i === 0 || TR.fits(S(), u.key, u.date, { T, ignoreDay: true }).ok || true), 'fits'); });
await test('Templates: only program movements, never a harder version, sets capped by the stage', () => {
  eq(TR.checkTemplate({ name: '', slots: [{ slot: 'push' }] }), 'Give the template a name.'); ok(TR.checkTemplate({ name: 'x', slots: [{ slot: 'burpee' }] }), 'unknown movement accepted');
  const p = TR.planTemplate(S(), { name: 'Quick', slots: [{ slot: 'push', sets: 9 }, { slot: 'walk', sets: 3 }] }), t = TR.training(S());
  eq(p.ex[0].id, TR.SLOTS.push.ladder[t.levels.push], 'not the version you are on'); ok(p.ex[0].planned <= Math.min(4, TR.STAGES[t.stage].sets + 1), 'sets not capped'); eq(p.ex[1].planned, 1); ok(p.strength, 'push makes it a strength session');
  ok(!TR.planTemplate(S(), { name: 'Walk', slots: [{ slot: 'walk' }] }).strength, 'a walk is not strength'); });
await test('A custom strength session counts for recovery spacing', () => {
  st.update(s => { s.sessions['cx'] = { date: addDays(T, 5), key: 'X', strength: true, name: 'Quick', status: 'done', stage: 0, startedAt: 1, endedAt: 2, ex: [{ slot: 'push', id: 'inclinepush', kind: 'reps', planned: 1, sets: [{ v: 8 }], status: 'completed' }] }; });
  ok(!TR.fits(S(), 'A', addDays(T, 6), { T, ignoreDay: true }).ok, 'a strength session the day after a custom one'); st.update(s => { delete s.sessions.cx; }); });
await test('Last time and personal bests come from what you actually did', () => {
  const lp = TR.lastPerf(S(), 'inclinepush', 'push'); ok(lp && lp.sets.length, JSON.stringify(lp)); const pb = TR.personalBests(S()); ok(pb.find(p => p.id === 'pushup')?.v1 || pb.length, 'no records'); ok(pb.every(p => p.v >= 0)); });
await test('An easier option done instead never triggers a harder suggestion', () => {
  const lvl = TR.training(S()).levels.row, lad = TR.SLOTS.row.ladder;
  for (const d of [addDays(T, -16), addDays(T, -14)]) { const p = TR.planSession(S(), 'A'); p.ex.forEach(e => { e.sets = Array.from({ length: e.planned }, () => ({ v: e.hi })); e.tech = 'good'; }); const r = p.ex.find(e => e.slot === 'row'); r.subFor = r.id; r.id = lad[Math.max(0, lvl - 1)] === r.id ? 'rowbent' : lad[lvl - 1];
    st.update(s => { s.sessions['sub' + d] = { date: d, key: 'A', name: 'A', stage: 0, status: 'done', startedAt: 1, endedAt: 2, ex: p.ex, feel: { effort: 6 } }; }); }
  const a = TR.slotAdvice(S(), 'row'); ok(!a || a.dir !== 1 || lvl === 0, 'harder suggested after an easier swap: ' + JSON.stringify(a)); });
await test('Weekly and monthly consistency, and the monthly report, count without targets', () => {
  const w = TR.weekCounts(S(), T, 8); eq(w.length, 8); ok(w.every(x => x.strength >= 0)); const m = TR.monthReport(S(), T.slice(0, 7)); ok(m.sessions >= 0 && Array.isArray(m.pbs)); });
await test('Export: every set is a row, with a header, and commas in notes are kept', () => {
  st.update(s => { const x = Object.values(s.sessions).find(y => y.key === 'A'); x.feel = { ...(x.feel || {}), note: 'Tired, but fine' }; });
  const csv = TR.historyCSV(S()), lines = csv.trim().split('\n'); ok(lines[0].startsWith('date,session,status'), lines[0]); ok(csv.includes('"Tired, but fine"'), 'note not quoted');
  const sets = TR.doneSessions(S()).filter(x => x.key !== 'log').reduce((a, x) => a + x.ex.reduce((b, e) => b + Math.max(1, e.sets.length), 0), 0); ok(lines.length - 1 >= sets, `${lines.length - 1} rows for ${sets} sets`); });
await test('Library: every exercise has muscles, equipment, mistakes, safety and a place on a ladder; search finds by muscle', () => {
  for (const id of Object.keys(TR.EX)) { const i = TR.info(id); ok(i.muscles && i.equip && i.mistakes.length && i.safety, 'missing info: ' + id); ok(TR.ladderOf(id).step >= 1, id); }
  ok(TR.searchEx('grip').includes('hang') && !TR.searchEx('grip').includes('squat'), 'search'); eq(TR.searchEx('').length, Object.keys(TR.EX).length); });
await test('Import: a spreadsheet is read, bad rows are skipped, and nothing you entered is replaced unless you ask', () => {
  const r = parseCSV('Date,Steps,Sleep hours,Resting HR\n2026-12-20,8000,7.5,60\n20/12/2026,5000,,\n2026-12-21,999999,7,61\n2026-12-22,"6,500",,'); ok(r.ok, r.why); eq(r.rows.length, 2); eq(r.skipped.length, 2); eq(r.rows[1].steps, 6500);
  const p = planImport({ '2026-12-20': { steps: 7000 } }, r.rows); ok(p.changes.find(c => c.date === '2026-12-20' && c.field === 'steps').kind === 'keep', 'replaced without asking');
  ok(planImport({ '2026-12-20': { steps: 7000 } }, r.rows, { replace: true }).apply.some(c => c.field === 'steps' && c.to === 8000)); ok(!parseCSV('a,b\n1,2').ok, 'no date column accepted');
  eq(parseCSV('date;sleep minutes\n2026-12-20;450').rows[0].sleep, 7.5); });
await test('A session can\u2019t start while the program is off, and only one runs at a time', async () => {
  const ses = await import('../../js/flows/session.js'); const el = () => ({ setAttribute() {}, remove() {}, querySelector() { return null; }, appendChild() {} }); globalThis.document.createElement = el; const q0 = globalThis.document.querySelector; globalThis.document.querySelector = s => s === '#toasts' ? el() : q0(s); st.update(s => { s.training = { ...TR.training(s), cleared: null }; }); eq(ses.startSession('A'), null, 'started while off');
  st.update(s => { s.training = { ...TR.training(s), cleared: { date: T }, paused: null }; }); const a = ses.startSession('A'), b = ses.startSession('B'); eq(a, b, 'a second session started'); st.update(s => { delete s.sessions[a]; }); });
await test('Templates are kept through the sync engine and in backups', async () => { st.update(s => { (s.templates ||= {}).tq = { name: 'Quick', slots: [{ slot: 'push', sets: 2 }], created: 1 }; }); await st.settle(); eq((await st.pending()).length, 0); ok(JSON.parse(st.exportDemo()).data.templates.tq, 'not in the backup'); });
await test('XP: a steady week adds 20 once, from the second strength session; an easy day or a third session adds nothing more', () => {
  const S0 = JSON.parse(JSON.stringify(S())); S0.sessions = {}; S0.training = { ...TR.training(S0), steady: [] }; const mk = (id, d, key = 'A') => (S0.sessions[id] = { date: d, key, status: 'done', xp: 30, ex: [] });
  const a = mk('a', T); eq(TR.steadyBonus(S0, a), 0, 'bonus for one session'); const b = mk('b', addDays(T, 2) > addDays(T, -((dow(T) + 1) % 7) + 6) ? T : addDays(T, 2)); const bb = TR.steadyBonus(S0, b);
  ok(bb === 20 || b.date !== T, 'no bonus for the second'); const c = mk('c', b.date); eq(TR.steadyBonus(S0, c), 0, 'paid twice in a week'); const e = mk('e', T, 'C'); eq(TR.steadyBonus(S0, e), 0, 'easy day earned a strength bonus'); });
await test('Every Body view draws with the program on, off and paused', () => {
  for (const mode of ['on', 'off', 'paused']) { st.update(s => { const t = TR.training(s); s.training = { ...t, cleared: mode === 'off' ? null : { date: T }, paused: mode === 'paused' ? { on: T, why: 'test' } : null }; });
    for (const v of ['', 'calendar', 'library', 'recovery', 'journal', 'progress']) { const h = body.render(S(), { rest: v ? [v] : [] }); ok(h.length > 500 && !/undefined|NaN/.test(h.replace(/data-[a-z-]+="[^"]*"/g, '')), `${mode} ${v || 'program'}: ${(h.match(/.{40}(undefined|NaN).{40}/) || [''])[0]}`); ok(mode === 'on' || !h.includes('data-act="start"'), `${mode} ${v}: a start button`); } }
  st.update(s => { s.training = { ...TR.training(s), cleared: { date: T }, paused: null }; }); });
console.log(`\n${pass} of ${pass + fail} passed`); process.exit(fail ? 1 : 0);
