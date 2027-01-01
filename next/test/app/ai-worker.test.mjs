// The Workers AI Worker (worker/ai/worker.js) with a fake AI binding and a fake KV store. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
const { handle, estimateNeurons } = await import('../../../worker/ai/worker.js');
const ORIGIN = 'https://level27.ticklyegypt.com';
const kv = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, m }; };
const ai = (reply = { answer: 'In short: 3 tasks are open.', evidence_refs: ['task:t1'] }, usage = { prompt_tokens: 500, completion_tokens: 60 }) => ({ calls: 0, run: async function (model, o) { this.calls++; this.last = { model, o }; return { response: JSON.stringify(reply), usage }; } });
const req = (body, origin = ORIGIN) => new Request('https://w.test/', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const good = { system: 'Reword.', question: 'Which tasks are open?', draft: '3 tasks are open.', evidence: [{ source_id: 'task:t1', computed_facts: { due: '2027-01-20' } }] };

test('a good request returns the model\u2019s JSON, using the small model with a low token cap', async () => {
  const env = { AI: ai(), BUDGET: kv() }, r = await handle(req(good), env);
  assert.equal(r.status, 200); assert.equal((await r.json()).answer, 'In short: 3 tasks are open.');
  assert.equal(env.AI.last.model, '@cf/meta/llama-3.2-3b-instruct'); assert.equal(env.AI.last.o.max_tokens, 300);
});
test('other websites are refused', async () => { const env = { AI: ai(), BUDGET: kv() }; assert.equal((await handle(req(good, 'https://evil.example'), env)).status, 403); assert.equal(env.AI.calls, 0); });
test('the daily call limit is enforced before the AI is called', async () => { const env = { AI: ai(), BUDGET: kv(), MAX_CALLS_PER_DAY: '2' };
  assert.equal((await handle(req(good), env)).status, 200); assert.equal((await handle(req(good), env)).status, 200);
  assert.equal((await handle(req(good), env)).status, 429); assert.equal(env.AI.calls, 2); });
test('the Neuron budget is enforced with a worst-case estimate, so it can never be passed', async () => { const env = { AI: ai(good, null), BUDGET: kv(), MAX_NEURONS_PER_DAY: '25' };
  let ok = 0; for (let i = 0; i < 10; i++) if ((await handle(req(good), env)).status === 200) ok++;
  const used = JSON.parse([...env.BUDGET.m.values()][0]); assert.ok(used.neurons <= 25, JSON.stringify(used)); assert.ok(ok >= 1 && ok < 10); });
test('the real usage replaces the estimate when the service reports it', async () => { const env = { AI: ai(undefined, { prompt_tokens: 1000, completion_tokens: 100 }), BUDGET: kv() };
  await handle(req(good), env); assert.equal(JSON.parse([...env.BUDGET.m.values()][0]).neurons, estimateNeurons(1000, 100)); });
test('no budget store, no AI call', async () => { const env = { AI: ai() }; assert.equal((await handle(req(good), env)).status, 503); assert.equal(env.AI.calls, 0); });
test('oversized or malformed requests are refused', async () => { const env = { AI: ai(), BUDGET: kv() };
  assert.equal((await handle(req({ ...good, question: 'x'.repeat(501) }), env)).status, 400); assert.equal((await handle(req({ question: 'x' }), env)).status, 400); assert.equal(env.AI.calls, 0); });
test('a limit error from Workers AI is passed on as a limit, so the app shows its built-in answer', async () => { const env = { AI: { run: async () => { throw new Error('You have used up your daily free allocation of 10,000 neurons'); } }, BUDGET: kv() };
  assert.equal((await handle(req(good), env)).status, 429); });
test('a model reply that is not JSON is refused', async () => { const env = { AI: { run: async () => ({ response: 'Sure! Here you go' }) }, BUDGET: kv() }; assert.equal((await handle(req(good), env)).status, 502); });
test('the estimate: a typical question costs about 13 Neurons, so 6,000 a day is roughly 450 questions', () => { const n = estimateNeurons(1500, 200); assert.ok(n >= 12 && n <= 14, String(n)); });
