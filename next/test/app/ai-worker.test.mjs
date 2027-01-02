// The Workers AI Worker (worker/ai/worker.js) with a fake AI binding and a stand-in Durable Object. No network.
// The stand-in handles one call at a time, as a Durable Object does with storage-only calls; a deployed burst test
// is still needed to confirm it on Cloudflare itself.
import test from 'node:test';
import assert from 'node:assert/strict';
const W = await import('../../../worker/ai/worker.js');
const { handle, estimateNeurons, AiBudget, resetKeyCache } = W;
const ORIGIN = 'https://claude-v3-intelligence.level27-preview.pages.dev', KEY = 'k'.repeat(12) + 'preview-secret-1';
const tick = () => new Promise(r => setTimeout(r, 0));
function storage(m = new Map()) { return { m, get: async k => { await tick(); return structuredClone(m.get(k)); }, put: async (k, v) => { await tick(); if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b)); else m.set(k, structuredClone(v)); } }; }
// serial = true: one call at a time (a Durable Object). serial = false: calls interleave (like a plain KV counter).
function doNamespace(serial = true) {
  const obj = new AiBudget({ storage: storage() }); let chain = Promise.resolve();
  const call = fn => serial ? (chain = chain.then(fn, fn)) : fn();
  // Only fetch, like a Durable Object stub of a class that doesn't extend DurableObject: plain method calls would fail.
  const stub = { fetch: (u, init) => call(() => obj.fetch(new Request(u, init))) };
  return { obj, idFromName: n => n, get: () => stub };
}
const ai = (reply = { answer: 'In short: 3 tasks are open.', evidence_refs: ['task:t1'] }, usage = { prompt_tokens: 500, completion_tokens: 60 }, delay = 5) => ({ calls: 0, async run(model, o) { this.calls++; this.last = { model, o }; await new Promise(r => setTimeout(r, delay)); return { response: JSON.stringify(reply), usage }; } });
const env0 = (o = {}) => ({ AI: ai(), BUDGET: doNamespace(), ALLOWED_ORIGINS: ORIGIN, PREVIEW_KEY: KEY, MAX_CALLS_PER_MINUTE: '1000', ...o });
const req = (body, { origin = ORIGIN, key = KEY, auth, method = 'POST', path = '/' } = {}) => new Request('https://w.test' + path, { method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(key ? { 'x-l27-key': key } : {}), ...(auth ? { Authorization: 'Bearer ' + auth } : {}) }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const good = { system: 'Reword.', question: 'Which tasks are open?', draft: '3 tasks are open.', evidence: [{ source_id: 'task:t1', computed_facts: { due: '2027-01-20' } }] };

// ---- who may use it ----
test('no key, a wrong key, or a key that is too short in the settings: refused before any AI call', async () => {
  const env = env0();
  assert.equal((await handle(req(good, { key: null }), env)).status, 401);
  assert.equal((await handle(req(good, { key: KEY.slice(0, -1) + 'x' }), env)).status, 401);
  assert.equal((await handle(req(good), { ...env, PREVIEW_KEY: 'short-key' })).status, 401);
  assert.equal((await handle(req(good), { ...env, PREVIEW_KEY: undefined })).status, 401, 'nothing set up: everything refused');
  assert.equal(env.AI.calls, 0);
});
test('a right key from another website is still refused, and Origin alone lets nobody in', async () => {
  const env = env0(); assert.equal((await handle(req(good, { origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await handle(req(good, { key: null }), env)).status, 401); assert.equal(env.AI.calls, 0);
});
test('with the right key, the reply comes back with its cost and time', async () => {
  const env = env0(), r = await handle(req(good), env);
  assert.equal(r.status, 200); assert.equal((await r.json()).answer, 'In short: 3 tasks are open.');
  assert.equal(r.headers.get('x-l27-neurons'), String(estimateNeurons(500, 60))); assert.ok(+r.headers.get('x-l27-ms') >= 0);
  assert.equal(env.AI.last.model, W.MODEL); assert.equal(env.AI.last.o.max_tokens, 300);
});

// ---- sign-in tokens for your account ----
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const SB = 'https://abcdefgh.supabase.co', USER = '11111111-2222-3333-4444-555555555555';
async function keys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  const sign = async (claims, head = { alg: 'ES256', kid: 'k1', typ: 'JWT' }) => { const d = enc(head) + '.' + enc(claims); const s = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(d)); return d + '.' + Buffer.from(s).toString('base64url'); };
  const fetchImpl = async url => { assert.equal(url, SB + '/auth/v1/.well-known/jwks.json'); return new Response(JSON.stringify({ keys: [pub] })); };
  return { sign, fetchImpl };
}
const now = Date.parse('2027-01-02T10:00:00Z'), claims = (o = {}) => ({ iss: SB + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub: USER, exp: now / 1000 + 3600, ...o });
test('your account: only a valid, unexpired token for your own user id gets through', async () => {
  resetKeyCache(); const { sign, fetchImpl } = await keys(), env = env0({ PREVIEW_KEY: undefined, SUPABASE_URL: SB, ALLOWED_USER_ID: USER }), o = { fetchImpl, now: () => now };
  const st = async t => (await handle(req(good, { key: null, auth: t }), env, o)).status;
  assert.equal(await st(await sign(claims())), 200);
  assert.equal(await st(await sign(claims({ exp: now / 1000 - 120 }))), 401, 'expired');
  assert.equal(await st(await sign(claims({ sub: 'someone-else' }))), 401, 'another user');
  assert.equal(await st(await sign(claims({ iss: 'https://other.supabase.co/auth/v1' }))), 401, 'another project');
  assert.equal(await st(await sign(claims({ role: 'anon', aud: 'anon' }))), 401, 'the public anon key');
  const t = await sign(claims()), [h, , s] = t.split('.'); assert.equal(await st(h + '.' + enc(claims({ sub: USER, exp: now / 1000 + 99999 })) + '.' + s), 401, 'changed after signing');
  assert.equal(await st(enc({ alg: 'none' }) + '.' + enc(claims()) + '.'), 401, 'unsigned');
  assert.equal(await st(await sign(claims(), { alg: 'ES256', kid: 'unknown' })), 401, 'unknown key');
  assert.equal(await st(await sign(claims()) + 'x'), 401);
});
test('an HS256 token works only when the project secret is set, and is checked the same way', async () => {
  const secret = 's'.repeat(40), d = enc({ alg: 'HS256', typ: 'JWT' }) + '.' + enc(claims());
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const tok = d + '.' + Buffer.from(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(d))).toString('base64url');
  const base = env0({ PREVIEW_KEY: undefined, SUPABASE_URL: SB, ALLOWED_USER_ID: USER }), o = { now: () => now, fetchImpl: async () => new Response('{"keys":[]}') };
  assert.equal((await handle(req(good, { key: null, auth: tok }), { ...base, SUPABASE_JWT_SECRET: secret }, o)).status, 200);
  assert.equal((await handle(req(good, { key: null, auth: tok }), base, o)).status, 401);
  assert.equal((await handle(req(good, { key: null, auth: tok }), { ...base, SUPABASE_JWT_SECRET: 'x'.repeat(40) }, o)).status, 401);
});

// ---- the daily budget under simultaneous requests ----
test('200 requests at once against a 150-call day: exactly 150 get through', async () => {
  const env = env0({ MAX_CALLS_PER_DAY: '150' }), rs = await Promise.all(Array.from({ length: 200 }, () => handle(req(good), env)));
  assert.equal(rs.filter(r => r.status === 200).length, 150); assert.equal(rs.filter(r => r.status === 429).length, 50); assert.equal(env.AI.calls, 150);
  assert.equal([...env.BUDGET.obj.storage.m.values()].find(v => v.calls).calls, 150);
});
test('the same burst against a plain read-then-write counter goes over, which is why the Durable Object is used', async () => {
  const env = env0({ MAX_CALLS_PER_DAY: '150', BUDGET: doNamespace(false) }), rs = await Promise.all(Array.from({ length: 200 }, () => handle(req(good), env)));
  assert.ok(rs.filter(r => r.status === 200).length > 150);
});
test('the Neuron cap holds under a burst, counting the worst case before each call', async () => {
  const env = env0({ AI: ai(good, null), MAX_NEURONS_PER_DAY: '60' }), rs = await Promise.all(Array.from({ length: 40 }, () => handle(req(good), env)));
  const used = [...env.BUDGET.obj.storage.m.values()].find(v => v.calls); assert.ok(used.neurons <= 60, JSON.stringify(used)); assert.ok(rs.some(r => r.status === 429));
});
test('the per-minute limit slows a burst even with budget left', async () => {
  const env = env0({ MAX_CALLS_PER_MINUTE: '10' }), rs = await Promise.all(Array.from({ length: 25 }, () => handle(req(good), env)));
  assert.equal(rs.filter(r => r.status === 200).length, 10); assert.equal((await rs.find(r => r.status === 429).json()).error, 'Too many questions this minute.');
});
test('the settings cannot raise the daily Neurons above 9,000, below the free 10,000', async () => {
  const env = env0({ AI: ai(good, null), MAX_NEURONS_PER_DAY: '50000', MAX_CALLS_PER_DAY: '100000' });
  for (let i = 0; i < 40; i++) await handle(req({ ...good, draft: 'x'.repeat(1990) }), env);
  assert.ok([...env.BUDGET.obj.storage.m.values()].find(v => v.calls).neurons <= 9000);
});
test('the real usage replaces the estimate, and /usage reports averages', async () => {
  const env = env0({ AI: ai(undefined, { prompt_tokens: 1000, completion_tokens: 100 }) });
  await handle(req(good), env); await handle(req(good), env);
  const u = await (await handle(req(null, { method: 'GET', path: '/usage' }), env)).json();
  assert.equal(u.calls, 2); assert.equal(u.neurons, 2 * estimateNeurons(1000, 100)); assert.equal(u.avg_neurons, estimateNeurons(1000, 100)); assert.ok(u.avg_ms >= 0);
  assert.equal((await handle(req(null, { method: 'GET', path: '/usage', key: null }), env)).status, 401);
});

// ---- outages and bad replies ----
test('no budget store, no AI call', async () => { const env = env0({ BUDGET: undefined }); assert.equal((await handle(req(good), env)).status, 503); assert.equal(env.AI.calls, 0); });
test('oversized or malformed requests are refused', async () => { const env = env0();
  assert.equal((await handle(req({ ...good, question: 'x'.repeat(501) }), env)).status, 400); assert.equal((await handle(req({ question: 'x' }), env)).status, 400); assert.equal(env.AI.calls, 0); });
test('an exhausted Workers AI allowance is passed on as a limit; an outage as a service error', async () => {
  assert.equal((await handle(req(good), env0({ AI: { run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } } }))).status, 429);
  assert.equal((await handle(req(good), env0({ AI: { run: async () => { throw new Error('upstream connect error'); } } }))).status, 502);
});
test('a model reply that is not JSON is refused', async () => { assert.equal((await handle(req(good), env0({ AI: { run: async () => ({ response: 'Sure! Here you go' }) } }))).status, 502); });
test('the estimate: a typical question costs about 5 Neurons, so the 150-a-day cap is reached long before 6,000 Neurons', () => { const n = estimateNeurons(1500, 200); assert.ok(n >= 4 && n <= 6, String(n)); assert.ok(n * 150 < 6000); });

test('an error inside still answers with CORS headers, so the app gets a reply and not a network failure', async () => {
  const env = env0({ BUDGET: { idFromName: n => n, get: () => ({ fetch: async () => { throw new Error('boom'); } }) } });
  const r = await handle(req(good), env); assert.equal(r.status, 500); assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN); assert.equal(env.AI.calls, 0);
});

test('the model call asks for no JSON mode, and a reply with words around the JSON is still read', async () => {
  const env = env0({ AI: { calls: 0, async run(m, o) { this.calls++; this.last = o; return { response: 'Sure! {"answer":"3 tasks are open.","evidence_refs":["task:t1"]} Hope that helps.', usage: { prompt_tokens: 100, completion_tokens: 20 } }; } } });
  const r = await handle(req(good), env); assert.equal(r.status, 200); assert.equal((await r.json()).answer, '3 tasks are open.'); assert.equal(env.AI.last.response_format, undefined);
  assert.equal(W.readJson('no json here'), null); assert.equal(W.readJson('[1,2]'), null);
});
test('a failed model call says why, gives back its reserved Neurons, and keeps CORS', async () => {
  const env = env0({ AI: { calls: 0, async run() { this.calls++; throw new Error('5006: Type mismatch of response_format'); } } });
  const r = await handle(req(good), env), b = await r.json(); assert.equal(r.status, 502); assert.match(b.detail, /5006/); assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const used = [...env.BUDGET.obj.storage.m.values()].find(v => v.calls); assert.equal(used.neurons, 0); assert.equal(used.calls, 1);
});

test('the current model: the OpenAI-style reply is read, and its own Neuron count is used', async () => {
  assert.equal(W.MODEL, '@cf/ibm-granite/granite-4.0-h-micro');
  const env = env0({ AI: { calls: 0, async run(m) { this.calls++; this.model = m; return { choices: [{ message: { content: '{"answer":"3 tasks are open.","evidence_refs":["task:t1"]}' } }], usage: { prompt_tokens: 400, completion_tokens: 40, neurons: 1.3 } }; } } });
  const r = await handle(req(good), env); assert.equal(r.status, 200); assert.equal((await r.json()).answer, '3 tasks are open.');
  assert.equal(r.headers.get('x-l27-neurons'), '2'); assert.equal(env.AI.model, W.MODEL);
  const used = [...env.BUDGET.obj.storage.m.values()].find(v => v.calls); assert.equal(used.neurons, 2);
});
