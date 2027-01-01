// Level 27 AI Worker (Cloudflare Workers AI). NOT DEPLOYED: it needs your Cloudflare account.
// It rewords the app's built-in answer; the app checks every reply and falls back to its own answer on any problem.
// Hard $0: run it on the Workers FREE plan, where Workers AI stops at 10,000 Neurons a day instead of billing.
// On top of that this Worker keeps its own daily budget (default 6,000 Neurons and 150 calls) and refuses past it,
// so even on a paid plan by mistake it would stop well inside the free allocation.
export const MODEL = '@cf/meta/llama-3.2-3b-instruct';
// Neurons per million tokens for this model, from Cloudflare's prices ($ per M tokens ÷ $0.011 per 1,000 Neurons):
// input $0.051 → about 4,637; output $0.335 → about 30,455. Rounded up so the count errs on the safe side.
export const NEURONS_PER_M = { in: 4700, out: 30500 };
export const estimateNeurons = (inTok, outTok) => Math.ceil((inTok * NEURONS_PER_M.in + outTok * NEURONS_PER_M.out) / 1e6);
const approxTokens = s => Math.ceil(String(s || '').length / 3.5);
const today = () => new Date().toISOString().slice(0, 10);

export async function handle(req, env, { now = Date.now } = {}) {
  const allowed = (env.ALLOWED_ORIGINS || 'https://level27.ticklyegypt.com').split(',').map(s => s.trim());
  const origin = req.headers.get('Origin') || '', cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, x-l27-token', 'Vary': 'Origin', 'Cache-Control': 'no-store' };
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  if (!allowed.includes(origin)) return json({ error: 'Not allowed.' }, 403);
  if (env.L27_TOKEN && req.headers.get('x-l27-token') !== env.L27_TOKEN) return json({ error: 'Not allowed.' }, 403);
  let body; try { body = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const { system, question, draft, evidence } = body || {};
  if (typeof question !== 'string' || typeof draft !== 'string' || !Array.isArray(evidence) || question.length > 500 || JSON.stringify(evidence).length > 12000) return json({ error: 'Bad request.' }, 400);
  // Daily budget, kept in KV. A missing KV binding means no budget can be kept, so the Worker refuses to run.
  if (!env.BUDGET) return json({ error: 'Budget store missing.' }, 503);
  const key = 'day:' + today(), used = JSON.parse((await env.BUDGET.get(key)) || '{"calls":0,"neurons":0}');
  const maxN = +env.MAX_NEURONS_PER_DAY || 6000, maxC = +env.MAX_CALLS_PER_DAY || 150, outMax = 300;
  const messages = [{ role: 'system', content: String(system || '').slice(0, 2000) }, { role: 'user', content: JSON.stringify({ question, draft, evidence }) }];
  const worst = estimateNeurons(approxTokens(messages.map(m => m.content).join('')), outMax);
  if (used.calls >= maxC || used.neurons + worst > maxN) return json({ error: 'Daily AI limit reached.' }, 429);
  used.calls++; used.neurons += worst; await env.BUDGET.put(key, JSON.stringify(used), { expirationTtl: 3 * 86400 });
  let out;
  try { out = await env.AI.run(MODEL, { messages, max_tokens: outMax, temperature: 0.2, response_format: { type: 'json_object' } }); }
  catch (e) { const msg = String(e?.message || e); return json({ error: /limit|quota|429|neuron/i.test(msg) ? 'Daily AI limit reached.' : 'AI service error.' }, /limit|quota|429|neuron/i.test(msg) ? 429 : 502); }
  // Replace the worst-case estimate with the real use when the service reports it.
  if (out?.usage?.prompt_tokens != null) { used.neurons += estimateNeurons(out.usage.prompt_tokens, out.usage.completion_tokens || 0) - worst; await env.BUDGET.put(key, JSON.stringify(used), { expirationTtl: 3 * 86400 }); }
  const text = typeof out?.response === 'string' ? out.response : JSON.stringify(out?.response ?? '');
  let reply; try { reply = JSON.parse(text); } catch { return json({ error: 'The model did not return JSON.' }, 502); }
  return json(reply);
}
export default { fetch: (req, env) => handle(req, env) };
