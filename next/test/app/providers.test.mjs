// V8 intelligence providers: contract, selection order, privacy gate, fallbacks, Ollama off by default, voice opt-in.
// Made-up data only, no network (every fetch is a stand-in). Run: node --test test/app/providers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const P = await import('../../js/intel/providers.js');
const { createAssistant, memoryStore, localRules } = await import('../../js/intel/assistant.js');

const T = '2027-01-20';
const day = (date, o = {}) => ({ date, xp: {}, prayers: [], spends: [], habits: {}, water: 0, ...o });
const fixture = () => ({
  schema: 2, settings: { longDays: [0], debts: [], path: { track: 'data', done: [], rate: {} }, habits: {} },
  months: { '2027-01': { start: 8000 } },
  days: { '2027-01-18': day('2027-01-18', { spends: [{ id: 's1', a: 120, c: 'food', n: 'Sample lunch', t: 1 }] }) },
  tasks: { t1: { title: 'Sample task A', date: '2027-01-20', done: false, area: 'mind' }, t2: { title: 'Sample task B', date: '2027-01-19', done: true, doneDate: '2027-01-19', area: 'career' } },
  goals: {}, projects: {}, career: {}, learning: [], careerPrep: {}, weeks: {}, ice: {}, vision: {}, sessions: {}, templates: {}, careerItems: [], timeline: [], ui: { dismissed: [] }
});

// A stand-in provider that records every call.
function fake(id, scope, o = {}) {
  const calls = [];
  const p = P.defineProvider({ id, scope, enabled: true, capabilities: { chat: true, json: true }, limits: { timeoutMs: 200, perDay: 5 }, ...o,
    complete: o.complete || (async ({ local, bundle }) => { calls.push(bundle.map(b => b.source_id)); return { answer: 'Reworded: ' + local.answer, evidence_refs: bundle.map(b => b.source_id).slice(0, 5) }; }) });
  return { p, calls };
}
const budgetStore = () => P.createBudget({ store: memoryStore(), today: () => T });

test('contract: defineProvider fills capabilities and limits, refuses bad providers', () => {
  const p = P.defineProvider({ id: 'x', scope: 'cloud', capabilities: { chat: true }, complete: async () => ({}) });
  assert.deepEqual(Object.keys(p.capabilities), P.CAPABILITIES);
  assert.equal(p.capabilities.vision, false); assert.equal(p.enabled, false); assert.equal(p.limits.timeoutMs, 8000);
  assert.throws(() => P.defineProvider({ id: 'y', scope: 'somewhere', complete() {} }));
  assert.throws(() => P.defineProvider({ id: 'z', scope: 'cloud' }));
  assert.throws(() => P.createRegistry([{ id: 'local', scope: 'device', complete() {} }]));
});

test('selection: your choice first, then listed fallbacks, then the built-in engine', () => {
  const a = fake('a', 'cloud'), b = fake('b', 'cloud', { available: () => false }), c = fake('c', 'computer');
  const reg = P.createRegistry([a.p, b.p, c.p]);
  assert.equal(P.selectProvider({ registry: reg, prefs: { choice: 'a' } }).provider.id, 'a');
  const s = P.selectProvider({ registry: reg, prefs: { choice: 'b', fallbacks: ['c'] } });
  assert.equal(s.provider.id, 'c'); assert.equal(s.skipped[0].why, 'not available');
  assert.equal(P.selectProvider({ registry: reg, prefs: { choice: 'b' } }).provider, localRules);
  assert.equal(P.selectProvider({ registry: reg, prefs: {} }).provider, localRules);
  assert.equal(P.selectProvider({ registry: reg, prefs: { choice: 'nope' } }).provider, localRules);
});

test('selection: capability and budget are checked, in that order', () => {
  const a = fake('a', 'cloud', { capabilities: { chat: true } }), reg = P.createRegistry([a.p]);
  const s = P.selectProvider({ registry: reg, prefs: { choice: 'a' }, need: ['chat', 'json'] });
  assert.equal(s.provider, localRules); assert.match(s.skipped[0].why, /lacks json/);
  const b = fake('b', 'cloud', { limits: { perDay: 2 } }), reg2 = P.createRegistry([b.p]), budget = budgetStore();
  budget.spend(b.p); budget.spend(b.p);
  const s2 = P.selectProvider({ registry: reg2, prefs: { choice: 'b' }, budget });
  assert.equal(s2.provider, localRules); assert.equal(s2.skipped[0].why, "today's limit reached");
});

test('selection: a fallback never sends records wider than your choice', () => {
  const local = fake('ol', 'computer', { available: () => false }), cloud = fake('cl', 'cloud');
  const reg = P.createRegistry([local.p, cloud.p]);
  const s = P.selectProvider({ registry: reg, prefs: { choice: 'ol', fallbacks: ['cl'] } });
  assert.equal(s.provider, localRules);
  assert.equal(s.skipped[1].why, 'would send your records wider than your choice');
});

test('privacy: device-only intents, kinds, imported rows, local-only mode and automations reach no provider', async () => {
  const a = fake('a', 'cloud'), reg = P.createRegistry([a.p]), router = P.createRouter({ registry: reg, prefs: () => ({ choice: 'a' }) });
  const base = { system: 's', question: 'q', local: { answer: 'x' }, bundle: [{ source_id: 'task:t1' }] };
  for (const intent of P.LOCAL_ONLY_INTENTS) await assert.rejects(router.complete({ ...base, intent }), e => e.code === 'local_only');
  for (const k of P.NEVER_SENT_KINDS) await assert.rejects(router.complete({ ...base, intent: 'money', bundle: [{ source_id: k + ':1' }] }), e => e.code === 'local_only');
  await assert.rejects(router.complete({ ...base, intent: 'money', imported: true }), e => e.code === 'local_only');
  await assert.rejects(router.complete({ ...base, intent: 'done', purpose: 'automation' }), e => e.code === 'local_only');
  const r2 = P.createRouter({ registry: reg, prefs: () => ({ choice: 'a', localOnly: true }) });
  await assert.rejects(r2.complete({ ...base, intent: 'done' }), e => e.code === 'local_only');
  assert.equal(a.calls.length, 0, 'the provider was never called');
  const r3 = P.createRouter({ registry: reg, prefs: () => ({ choice: 'a', allowInAutomations: true }) });
  await r3.complete({ ...base, intent: 'done', purpose: 'automation' });
  assert.equal(a.calls.length, 1, 'automations use AI only when you allow it');
});

test('through the assistant: a routed provider rewords, and falls back to the built-in answer on error, timeout and budget', async () => {
  const ok = fake('ok', 'cloud'), reg = P.createRegistry([ok.p]);
  const mk = (prefs, budget = null) => createAssistant({ getState: fixture, today: () => T, provider: P.createRouter({ registry: reg, prefs: () => prefs, budget }), settings: { timeoutMs: 100 }, store: memoryStore() });
  const r = await mk({ choice: 'ok' }).ask({ query: 'What did I accomplish this week?' });
  assert.equal(r.meta.source, 'ok'); assert.match(r.response.answer, /^Reworded: /);
  // error
  const bad = fake('bad', 'cloud', { complete: async () => { throw new Error('boom'); } }); reg.register(bad.p);
  const e1 = await mk({ choice: 'bad' }).ask({ query: 'What did I accomplish this week?' });
  assert.equal(e1.meta.source, 'local'); assert.equal(e1.meta.state, 'unavailable');
  // timeout: the provider's own limit (200 ms) ends the call
  const slow = fake('slow', 'cloud', { complete: ({ signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))) }); reg.register(slow.p);
  const t0 = Date.now(), e2 = await mk({ choice: 'slow' }).ask({ query: 'What did I accomplish this week?' });
  assert.equal(e2.meta.source, 'local'); assert.ok(['slow', 'unavailable'].includes(e2.meta.state)); assert.ok(Date.now() - t0 < 2000);
  // budget
  const budget = budgetStore(); for (let i = 0; i < 5; i++) budget.spend(ok.p);
  const e3 = await mk({ choice: 'ok' }, budget).ask({ query: 'What did I accomplish this week?' });
  assert.equal(e3.meta.source, 'local'); assert.equal(e3.meta.state, 'limit');
  // a medical question never reaches the router at all
  const before = ok.calls.length, m = await mk({ choice: 'ok' }).ask({ query: 'Do I have a vitamin deficiency?' });
  assert.equal(m.meta.source, 'local'); assert.equal(ok.calls.length, before);
});

test('Workers AI adapter wraps the existing endpoint call, stays on only with an address', async () => {
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push({ url, body: JSON.parse(init.body), headers: init.headers }); return { ok: true, status: 200, json: async () => ({ answer: 'Sample reply', evidence_refs: [] }) }; };
  const w = P.workersAiProvider({ url: 'https://ai.example.test/', fetchImpl, headers: () => ({ 'x-l27-key': 'sample-not-a-key' }) });
  assert.equal(w.scope, 'cloud'); assert.equal(w.enabled, true); assert.ok(w.available());
  const out = await w.complete({ system: 's', question: 'q', local: { answer: 'a' }, bundle: [{ source_id: 'task:t1', excerpt: 'e', revision: 'r1' }] });
  assert.equal(out.answer, 'Sample reply'); assert.equal(sent[0].url, 'https://ai.example.test/');
  assert.deepEqual(Object.keys(sent[0].body), ['system', 'question', 'draft', 'evidence']);
  assert.equal(sent[0].body.evidence[0].revision, undefined, 'only the four evidence fields are sent');
  assert.equal(P.workersAiProvider({ fetchImpl }).enabled, false);
  const e401 = P.workersAiProvider({ url: 'https://ai.example.test/', fetchImpl: async () => ({ ok: false, status: 401 }) });
  await assert.rejects(e401.complete({ system: 's', question: 'q', local: { answer: 'a' }, bundle: [] }), e => e.code === 'auth');
});

test('Ollama is off by default and never calls out until switched on', async () => {
  let called = 0; const fetchImpl = async () => { called++; return { ok: true, status: 200, json: async () => ({}) }; };
  const o = P.ollamaProvider({ fetchImpl });
  assert.equal(o.enabled, false); assert.equal(o.available(), false); assert.equal(o.scope, 'computer');
  await assert.rejects(o.complete({ system: 's', question: 'q', local: { answer: 'a' }, bundle: [] }), e => e.code === 'unavailable');
  const reg = P.createRegistry([o]), s = P.selectProvider({ registry: reg, prefs: { choice: 'ollama' } });
  assert.equal(s.provider, localRules); assert.equal(s.skipped[0].why, 'switched off');
  assert.equal(P.ollamaProvider({ enabled: true, fetchImpl }).available(), false, 'no model named, still off');
  assert.equal(called, 0);
});

test('Ollama only talks to this computer, and sends the same payload as the Worker', async () => {
  for (const baseUrl of ['http://192.168.1.20:11434', 'https://ollama.example.test', 'http://localhost.example.test:11434', 'http://0.0.0.0:11434'])
    assert.equal(P.ollamaProvider({ baseUrl, model: 'sample-model:4b', enabled: true, fetchImpl: async () => ({}) }).available(), false, baseUrl);
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ message: { role: 'assistant', content: '{"answer":"Sample","evidence_refs":["task:t1"]}' }, done: true }) }; };
  const o = P.ollamaProvider({ model: 'sample-model:4b', enabled: true, think: false, fetchImpl });
  assert.equal(o.enabled, true); assert.ok(o.available());
  const out = await o.complete({ system: 'sys', question: 'q', local: { answer: 'draft' }, bundle: [{ source_id: 'task:t1', excerpt: 'e', revision: 'r', computed_facts: {} }] });
  assert.equal(sent[0].url, 'http://localhost:11434/api/chat');
  assert.equal(sent[0].body.stream, false); assert.equal(sent[0].body.think, false); assert.equal(sent[0].body.format.type, 'object');
  assert.deepEqual(Object.keys(JSON.parse(sent[0].body.messages[1].content)), ['question', 'draft', 'evidence']);
  assert.equal(JSON.parse(out).answer, 'Sample');
  const denied = P.ollamaProvider({ model: 'm', enabled: true, fetchImpl: async () => ({ ok: false, status: 403 }) });
  await assert.rejects(denied.complete({ system: 's', question: 'q', local: { answer: 'a' }, bundle: [] }), e => e.code === 'auth');
  const p = await P.probeOllama({ baseUrl: 'http://192.168.1.20:11434', model: 'm', fetchImpl });
  assert.equal(p.ok, false);
});

test('an Ollama reply goes through the same checks as any other provider', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ message: { content: '{"answer":"You spent 9,876 EGP.","evidence_refs":["day:2027-01-18:spend:s1"]}' } }) });
  const reg = P.createRegistry([P.ollamaProvider({ model: 'sample-model:4b', enabled: true, fetchImpl })]);
  const a = createAssistant({ getState: fixture, today: () => T, provider: P.createRouter({ registry: reg, prefs: () => ({ choice: 'ollama' }) }), store: memoryStore() });
  const r = await a.ask({ query: 'Where did my money go this month?' });
  assert.equal(r.meta.source, 'local'); assert.equal(r.meta.state, 'fallback', 'an invented number is caught');
});

test('voice: off unless you turn it on; browser speech service needs its own yes', () => {
  const none = P.voiceSupport({}), cloudOnly = P.voiceSupport({ webkitSpeechRecognition: function () {}, speechSynthesis: {} });
  const Rec = function () {}; Rec.available = async () => 'available';
  const onDevice = P.voiceSupport({ SpeechRecognition: Rec, speechSynthesis: {} });
  assert.deepEqual(none, { speechIn: false, onDeviceIn: false, speechOut: false });
  assert.equal(P.voiceMode({}, cloudOnly).ok, false);
  assert.equal(P.voiceMode({ voiceOn: true }, none).ok, false);
  assert.equal(P.voiceMode({ voiceOn: true }, cloudOnly).ok, false, 'no silent upload of audio');
  assert.equal(P.voiceMode({ voiceOn: true, voiceCloudOk: true }, cloudOnly).mode, 'browser-cloud');
  assert.equal(P.voiceMode({ voiceOn: true }, onDevice, true).mode, 'on-device');
  assert.equal(P.voiceMode({ voiceOn: true }, onDevice, false).ok, false, 'language pack not ready');
});

test('the Ask screen sends every AI call through the V8 router, with its privacy gate and daily count', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../js/screens/intel.js', import.meta.url), 'utf8');
  assert.match(src, /createRouter\(\{ registry, prefs: \(\) => \(\{ choice: prefs\.provider, localOnly: prefs\.localOnly/);
  assert.match(src, /budget: createBudget\(\{ store, today \}\)/);
  assert.doesNotMatch(src, /endpointProvider\(/, 'no direct call to an AI service that skips the router');
  assert.match(src, /prefs\.localOnly \|\| prefs\.provider === 'local' \? localRules : router/);
});

test('spoken answers: only a voice on this device, matching the language; an online voice is never used', () => {
  const v = (name, lang, localService) => ({ name, lang, localService });
  assert.equal(P.pickLocalVoice([v('Online EN', 'en-US', false), v('Device EN', 'en-GB', true)], 'en').voice.name, 'Device EN');
  const only = P.pickLocalVoice([v('Online AR', 'ar-EG', false)], 'ar');
  assert.equal(only.voice, null); assert.match(only.reason, /made online/);
  assert.equal(P.pickLocalVoice([v('Device EN', 'en-US', true)], 'ar').voice, null);
  assert.equal(P.pickLocalVoice([], 'en').voice, null);
});
test('spoken answers read the checked answer text only, never records or drafts', () => {
  const t = P.speechText({ answer: 'You finished  3 tasks.\n', evidence_refs: ['tasks/t1'], draft_actions: [{ title: 'x' }] });
  assert.equal(t, 'You finished 3 tasks.'); assert.equal(P.speechText(null), '');
});
test('the Ask screen keeps spoken answers off until switched on, and speaks only through pickLocalVoice', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../../js/screens/intel.js', import.meta.url), 'utf8');
  assert.match(src, /voiceOut: false,/); assert.match(src, /pickLocalVoice\(speechSynthesis\.getVoices\(\)/); assert.match(src, /speechText\(m\.response\)/);
  assert.equal((src.match(/speechSynthesis\.speak\(/g) || []).length, 1);
});
test('voice input on the Ask screen: off by default, the browser service needs its own tick, and words only fill the box', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../../js/screens/intel.js', import.meta.url), 'utf8');
  assert.match(src, /voiceIn: false, voiceCloudOk: false,/);
  assert.match(src, /voiceMode\(\{ voiceOn: prefs\.voiceIn, voiceCloudOk: prefs\.voiceCloudOk \}/);
  const onresult = src.match(/r\.onresult = e => \{[^\n]*\};/)[0];
  assert.doesNotMatch(onresult, /ask\(|submit|requestSubmit|click\(/, 'speech never sends the question');
  assert.match(src, /voiceCloudOk: el\.namedItem\('voiceIn'\)\?\.checked && /, 'turning voice off also drops the browser-service yes');
  assert.match(src, /if \(mode\.mode === 'on-device'\) r\.processLocally = true/);
});
test('the Ask screen names which service answered and where it runs', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../../js/screens/intel.js', import.meta.url), 'utf8');
  assert.match(src, /SCOPE_WORDS = \{ device: 'this device', computer: 'this computer', cloud: 'online' \}/);
  assert.match(src, /whoAnswered\(m\.source\)/); assert.match(src, /Cloudflare Workers AI · online/); assert.match(src, /· this device<\/option>/);
});
