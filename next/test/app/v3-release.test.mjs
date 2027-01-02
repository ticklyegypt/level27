// V3 release checks (Jan 2, evening): Ask in the account, built-in answers on records shaped like the account's,
// the release switch, what may go to the AI, and that the live V2 app (not yet updated) keeps the new records safe.
// Made-up records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const F = await import('../../js/core/features.js'), R = await import('../../js/core/records.js'), OLD = await import('../fixtures/records-live-v2.js');
const { answer, SUGGESTED } = await import('../../js/intel/engine.js'), A = await import('../../js/intel/assistant.js'), { seed } = await import('../../js/demo/seed.js');
const { today } = await import('../../js/core/time.js');
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const T = today();

test('the release opens Ask in the account, and only Ask; no AI address is set, so nothing is sent', () => {
  const cfg = load('../../../config.js'); const L27_CONFIG = new Function('window', cfg + '; return window.L27_CONFIG;')({});
  assert.deepEqual(L27_CONFIG.features, { ask: true }); assert.equal(L27_CONFIG.aiUrl, undefined);
  assert.equal(F.featureOn('ask', { settings: {}, account: true, cfg: L27_CONFIG }), true);
  assert.equal(F.featureOn('ask', { settings: { features: { ask: false } }, account: true, cfg: L27_CONFIG }), false, 'you can switch it off');
  assert.equal(F.featureOn('ask', { settings: {}, account: true, cfg: {} }), false, 'a closed gate keeps it off');
  assert.equal(F.screenOn('intel', { settings: {}, account: true, cfg: {} }), false); assert.equal(F.screenOn('money', { settings: {}, account: true, cfg: {} }), true);
});

// A small account like yours today (a few records), built through the same record round trip the account uses.
function sparse() {
  const S = { schema: 2, settings: { created: T, name: 'Made-up person', city: 'Cairo', reminders: {}, habits: {} }, days: { [T]: { date: T, water: 3, spends: [{ id: 's1', n: 'Made-up lunch', a: 120, c: 'food' }] } },
    tasks: { t1: { id: 't1', title: 'Made-up task A', area: 'mind', date: T }, t2: { id: 't2', title: 'Made-up task B', area: 'work', date: T, done: true, doneDate: T } },
    projects: {}, goals: {}, months: {}, vision: {}, ice: {}, career: {}, weeks: {}, sessions: {}, templates: {}, careerPrep: {}, insightState: {} };
  return R.fromRecords([...R.toRecords(S).values()]);
}
test('built-in answers on a small, account-shaped set of records: every suggested question answers, with references, and never shows NaN or undefined', () => {
  for (const S of [sparse(), R.fromRecords([...R.toRecords(seed()).values()])]) for (const q of SUGGESTED) {
    const out = answer(S, { query: q }, T), text = out.response.answer;
    assert.equal(typeof text, 'string'); assert.ok(text.length > 10, q); assert.doesNotMatch(text, /NaN|undefined|\[object/, q + ': ' + text);
    for (const ref of out.response.evidence_refs) assert.ok(out.bundle.some(b => b.source_id === ref), 'every reference is a record that was read');
  }
});
test('an empty account (settings only) still answers plainly', () => {
  const S = R.fromRecords([{ col: 'settings', id: 'settings', data: { name: 'Made-up person', city: 'Cairo' } }]);
  for (const q of SUGGESTED) { const t = answer(S, { query: q }, T).response.answer; assert.ok(t.length > 5); assert.doesNotMatch(t, /NaN|undefined/); }
});
test('the live V2 app, before it updates, ignores insight records and never deletes them', () => {
  const recs = [...R.toRecords({ ...sparse(), insightState: { 'ins-1': { state: 'dismissed', at: 1 } } }).values()];
  assert.ok(recs.some(r => r.col === 'insightState'));
  const S = OLD.fromRecords(recs); assert.equal(S.insightState, undefined, 'the old app does not load them');
  const back = OLD.toRecords(S); assert.ok(![...back.values()].some(r => r.col === 'insightState'), 'and never writes them back');
  assert.ok(!OLD.MAPS.includes('insightState'));
});
test('what may go to the AI: money and savings stay on the device until allowed; tasks may go', async () => {
  const S = R.fromRecords([...R.toRecords(seed()).values()]); let sent = [];
  const provider = { id: 'fake', name: 'fake', available: () => true, complete: async (req) => { sent.push(req); return { answer: req.draft || 'ok', evidence_refs: req.bundle?.map?.(b => b.source_id) || [] }; } };
  const a = A.createAssistant({ getState: () => S, today: () => T, provider, settings: { localOnly: false, dailyLimit: 50, aiSources: A.AI_DEFAULT_SOURCES } });
  const money = await a.ask({ query: 'Where did my money go this month?' });
  assert.equal(money.meta.source, 'local'); assert.match(money.response.warnings.join(' '), /haven.t allowed to go to the AI/); assert.equal(sent.length, 0, 'nothing sent for money');
  const bundle = answer(S, { query: 'Which tasks are still unfinished?' }, T).bundle; assert.deepEqual(A.notAllowedForAi(bundle), [], 'a task answer may go');
  assert.deepEqual(A.notAllowedForAi([{ source_id: 'goal:g1' }, { source_id: 'day:2027-01-02:spend:s1' }, { source_id: 'task:t1' }]).sort(), ['money', 'savings']);
  assert.deepEqual(A.AI_DEFAULT_SOURCES, ['tasks', 'projects', 'career', 'checkins']);
});
test('Ask in the account: its own storage, no sample AI, no preview key field, and a plain privacy line', () => {
  const src = load('../../js/screens/intel.js');
  assert.match(src, /const NS = ACCOUNT \? 'l27v2:acct:' : 'l27v2:demo:'/);
  assert.match(src, /\.\.\.\(ACCOUNT \? \{\} : \{ mock: mockProvider/); assert.match(src, /AI_URL && !ACCOUNT \? `<div class="row nowrap"/);
  assert.match(src, /Answers come from your own records on this device\. Nothing is sent anywhere\./);
  assert.match(src, /get aiSources\(\) \{ return prefs\.aiSources \|\| AI_DEFAULT_SOURCES; \}/);
  const main = load('../../js/main.js'); assert.match(main, /screenOn\(name, featureCtx\(\)\)/); assert.doesNotMatch(main, /\['system', 'intel'\]\.includes\(name\) && accountMode\(\)/);
});
