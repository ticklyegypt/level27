// The Ask screen's assistant talking to the real Worker code (worker/ai/worker.js) with a fake Workers AI. No network.
// Checks accuracy against the built-in answers, what is sent, outages, limits, and that the built-in engine stands alone.
import test from 'node:test';
import assert from 'node:assert/strict';
const W = await import('../../../worker/ai/worker.js');
const { createAssistant, endpointProvider, memoryStore } = await import('../../js/intel/assistant.js');
const { SUGGESTED, answer } = await import('../../js/intel/engine.js');

const T = '2027-01-20', ORIGIN = 'https://claude-v3-intelligence.level27-preview.pages.dev', KEY = 'preview-key-' + 'x'.repeat(20);
const day = (date, o = {}) => ({ date, xp: {}, prayers: [], spends: [], habits: {}, water: 0, ...o });
const S = {
  schema: 2, settings: { longDays: [0], debts: [], path: { track: 'data', done: [0], rate: {} }, habits: {} },
  months: { '2027-01': { start: 10000 } },
  days: { '2027-01-16': day('2027-01-16', { checked: true, spends: [{ id: 's1', a: 300, c: 'food', n: 'Groceries', t: 1 }] }), '2027-01-19': day('2027-01-19', { sleep: 4.5, rhr: 88, pod: 4200, note: 'private note' }) },
  tasks: { t1: { title: 'Send the report', date: '2027-01-17', done: true, doneDate: '2027-01-17' }, t2: { title: 'Call the bank', date: '2027-01-14', first: '2027-01-10', done: false }, t3: { title: 'Fix the bike', date: T, done: false } },
  projects: {}, goals: {}, learning: [],
};
function storage(m = new Map()) { return { m, get: async k => structuredClone(m.get(k)), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b)); else m.set(k, structuredClone(v)); } }; }
function budgetNs() { const o = new W.AiBudget({ storage: storage() }); let c = Promise.resolve(); const stub = { fetch: (u, init) => (c = c.then(() => o.fetch(new Request(u, init)))) }; return { idFromName: x => x, get: () => stub }; }
// A fake model: "faithful" rewords the draft and cites what it was given; other modes misbehave on purpose.
const model = (mode = 'faithful') => ({ calls: 0, async run(_, o) { this.calls++; const u = JSON.parse(o.messages[1].content); const refs = u.evidence.map(e => e.source_id);
  if (mode === 'down') throw new Error('upstream connect error');
  if (mode === 'quota') throw new Error('4006: daily free allocation of 10,000 neurons used');
  if (mode === 'prose') return { response: 'Sure! ' + u.draft };
  if (mode === 'invent') return { response: JSON.stringify({ answer: u.draft + ' That is 23% more than last week.', evidence_refs: refs }) };
  if (mode === 'claims') return { response: JSON.stringify({ answer: 'I moved your overdue tasks to today.', evidence_refs: refs }) };
  return { response: JSON.stringify({ answer: 'In short: ' + u.draft, evidence_refs: refs }), usage: { prompt_tokens: 600, completion_tokens: 80 } }; } });
function setup(mode, o = {}) {
  const env = { AI: model(mode), BUDGET: budgetNs(), ALLOWED_ORIGINS: ORIGIN, PREVIEW_KEY: KEY, MAX_CALLS_PER_MINUTE: '1000', ...o.env }, sent = [];
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return W.handle(new Request(url, { ...init, headers: { ...init.headers, Origin: ORIGIN } }), env); };
  const provider = endpointProvider({ url: 'https://level27-ai.example.workers.dev/', name: 'Cloudflare Workers AI', fetchImpl, headers: () => ({ 'x-l27-key': o.key ?? KEY }) });
  const a = createAssistant({ getState: () => S, today: () => T, provider, store: memoryStore(), settings: { localOnly: !!o.localOnly, dailyLimit: 50, timeoutMs: 2000 } });
  return { a, env, sent };
}
const nums = s => (s.match(/\d[\d,.]*/g) || []).map(x => x.replace(/,/g, '').replace(/\.$/, ''));

test('accuracy: for every suggested question the AI answer passes the checks and uses only the built-in answer\u2019s numbers', async () => {
  const { a, env } = setup('faithful');
  for (const q of SUGGESTED) {
    const local = answer(S, { query: q }, T), out = await a.ask({ query: q });
    if (['medical', 'transaction', 'unsupported'].includes(local.intent)) { assert.equal(out.meta.source, 'local', q); continue; }
    assert.equal(out.meta.state, 'ok', q); assert.equal(out.meta.source, out.intent === 'wallets' ? 'local' : 'endpoint', q); // wallet figures never leave the device
    assert.ok(nums(out.response.answer).every(n => nums(local.response.answer).includes(n)), q + ' -> ' + out.response.answer);
    assert.deepEqual(out.response.draft_actions, local.response.draft_actions, 'drafts always come from the built-in engine');
  }
  assert.ok(env.AI.calls > 0);
});
test('an AI reply that invents a number, claims an action or is not JSON is replaced by the built-in answer', async () => {
  for (const mode of ['invent', 'claims', 'prose']) {
    const { a } = setup(mode), q = 'What did I accomplish this week?', out = await a.ask({ query: q });
    assert.equal(out.meta.source, 'local', mode); assert.ok(out.response.answer.startsWith(answer(S, { query: q }, T).response.answer.slice(0, 20)), mode);
    assert.ok(['fallback', 'unavailable'].includes(out.meta.state), mode + ' ' + out.meta.state);
  }
});
test('outage, exhausted quota, the Worker\u2019s own limit, and a missing key all end in the built-in answer with a plain note', async () => {
  const q = 'What should I do first today?';
  assert.equal((await setup('down').a.ask({ query: q })).meta.state, 'unavailable');
  assert.equal((await setup('quota').a.ask({ query: q })).meta.state, 'limit');
  const lim = setup('faithful', { env: { MAX_CALLS_PER_DAY: '1' } }); await lim.a.ask({ query: q }); lim.a.clearCache();
  const second = await lim.a.ask({ query: 'What did I accomplish this week?' }); assert.equal(second.meta.state, 'limit'); assert.match(second.response.warnings.join(' '), /limit is reached/);
  const nokey = await setup('faithful', { key: 'wrong' }).a.ask({ query: q }); assert.equal(nokey.meta.state, 'unavailable'); assert.equal(nokey.meta.source, 'local');
});
test('privacy: only the question, the draft and the evidence cards are sent, never health fields or day notes', async () => {
  const { a, sent } = setup('faithful');
  for (const q of SUGGESTED) await a.ask({ query: q });
  assert.ok(sent.length > 0);
  for (const b of sent) {
    assert.deepEqual(Object.keys(b).sort(), ['draft', 'evidence', 'question', 'system']);
    for (const e of b.evidence) assert.ok(Object.keys(e).every(k => ['source_id', 'timestamp', 'excerpt', 'computed_facts'].includes(k)));
    const txt = JSON.stringify(b); for (const bad of ['sleep', 'rhr', '4200', 'private note', '"pod"']) assert.ok(!txt.includes(bad), bad);
  }
});
test('privacy: a source you turned off is neither answered from nor sent', async () => {
  const { a, sent } = setup('faithful');
  await a.ask({ query: 'How much did I spend this month?', allowed_sources: ['tasks'] });
  assert.ok(sent.every(b => !JSON.stringify(b).includes('Groceries')));
});
test('local only (the default on the Ask screen) sends nothing, and the built-in engine needs no network at all', async () => {
  const { a, sent, env } = setup('faithful', { localOnly: true });
  for (const q of SUGGESTED) { const out = await a.ask({ query: q }); assert.equal(out.meta.source, 'local'); assert.ok(out.response.answer); }
  assert.equal(sent.length, 0); assert.equal(env.AI.calls, 0);
  const t0 = performance.now(); for (let i = 0; i < 200; i++) answer(S, { query: SUGGESTED[i % SUGGESTED.length] }, T);
  const ms = (performance.now() - t0) / 200; assert.ok(ms < 20, `built-in answer took ${ms.toFixed(2)} ms`); console.log(`# built-in answer: ${ms.toFixed(2)} ms on average`);
});
test('the live check reports the key check, speed, Neurons, the per-minute limit and today\u2019s totals', async () => {
  const { liveCheck } = await import('../../js/intel/assistant.js');
  const env = { AI: model('faithful'), BUDGET: budgetNs(), ALLOWED_ORIGINS: ORIGIN, PREVIEW_KEY: KEY, MAX_CALLS_PER_MINUTE: '10' };
  const fetchImpl = (url, init = {}) => W.handle(new Request(url, { ...init, headers: { ...(init.headers || {}), Origin: ORIGIN } }), env);
  const samples = SUGGESTED.slice(0, 4).map(q => { const r = answer(S, { query: q }, T); return { question: q, draft: r.response.answer, evidence: r.bundle.map(({ source_id, timestamp, excerpt, computed_facts }) => ({ source_id, timestamp, excerpt, computed_facts })) }; });
  const r = await liveCheck({ url: 'https://level27-ai.example.workers.dev/', key: KEY, fetchImpl, samples });
  assert.equal(r.noKey, 401); assert.equal(r.wrongKey, 401); assert.equal(r.summary.authOk, true);
  assert.equal(r.summary.answered, 4); assert.ok(r.summary.avgNeurons > 0);
  assert.equal(r.burst.ok, 6, 'the 10-a-minute cap leaves 6 after the 4 questions'); assert.equal(r.burst.limited, 6); assert.equal(r.summary.limitWorks, true);
  assert.equal(r.usage.calls, 10); assert.ok(r.usage.avg_neurons > 0);
});
