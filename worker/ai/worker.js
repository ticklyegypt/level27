// Level 27 AI Worker (Cloudflare Workers AI, Free plan). It rewords the app's built-in answer; the app checks every
// reply and shows its own answer whenever anything is off.
//
// Who may use it (checked before anything else, fails closed):
// - Previews: a key that only you hold (Worker secret PREVIEW_KEY, 24+ characters), typed once into the preview's
//   Ask settings and sent as x-l27-key. It is never in the page's code.
// - Your account: your Supabase sign-in token (Authorization: Bearer). The Worker checks its signature against your
//   project's published keys (or the HS256 secret if your project still uses one), that it has not expired, that it is
//   for "authenticated" users of your project, and that its user id is yours (ALLOWED_USER_ID).
// - With neither set up, every request is refused. Origin is checked too, but only as an extra filter.
//
// Daily budget: one Durable Object (SQLite-backed, Free plan) holds the count. A Durable Object handles its requests
// one at a time and holds new ones while its storage is being read or written, so simultaneous requests cannot pass
// the limit. Each call reserves a worst-case cost first and settles to the real cost after.
// Llama 3.2 3B was retired by Cloudflare on 2026-11-20 (calls answer 410, code 5028). Granite 4.0 H Micro answers
// plain JSON from the prompt and is cheap.
export const MODEL = '@cf/ibm-granite/granite-4.0-h-micro';
// Neurons per million tokens for this model, from Cloudflare's prices ($ per M tokens ÷ $0.011 per 1,000 Neurons):
// input $0.017 → about 1,546; output $0.112 → about 10,182. Rounded up so the count errs on the safe side.
// When the reply reports its own Neuron count, that real figure is used instead.
export const NEURONS_PER_M = { in: 1600, out: 10200 };
export const estimateNeurons = (inTok, outTok) => Math.ceil((inTok * NEURONS_PER_M.in + outTok * NEURONS_PER_M.out) / 1e6);
const approxTokens = s => Math.ceil(String(s || '').length / 3.5);
const OUT_MAX = 300, EMPTY = () => ({ calls: 0, neurons: 0, done: 0, ms: 0 });

// ---- the budget ----
export class AiBudget {
  constructor(ctx) { this.storage = ctx.storage; }
  // Reserves `worst` Neurons for today. Refuses past the daily Neurons, the daily calls or the per-minute calls.
  // Only storage calls happen between the read and the write, so no other request can slip in between.
  async reserve({ day, minute, worst, maxN, maxC, perMin }) {
    const d = (await this.storage.get('day:' + day)) || EMPTY(), m = (await this.storage.get('min:' + minute)) || 0;
    if (d.calls >= maxC) return { ok: false, reason: 'calls' };
    if (d.neurons + worst > maxN) return { ok: false, reason: 'neurons' };
    if (m >= perMin) return { ok: false, reason: 'minute' };
    d.calls++; d.neurons += worst;
    await this.storage.put({ ['day:' + day]: d, ['min:' + minute]: m + 1 });
    return { ok: true };
  }
  async settle({ day, delta, ms }) {
    const d = (await this.storage.get('day:' + day)) || EMPTY();
    d.neurons = Math.max(0, d.neurons + delta); if (ms != null) { d.done++; d.ms += ms; }
    await this.storage.put('day:' + day, d); return d;
  }
  async usage({ day }) { return (await this.storage.get('day:' + day)) || EMPTY(); }
  // Called through the Durable Object's fetch, which works for every class without extra imports
  // (plain method calls on the stub need the class to extend DurableObject, and failed on the live Worker).
  async fetch(request) {
    const op = new URL(request.url).pathname.slice(1);
    if (!['reserve', 'settle', 'usage'].includes(op)) return new Response('{}', { status: 404 });
    return Response.json(await this[op](await request.json()));
  }
}
const budgetCall = (stub, op, args) => stub.fetch('https://budget/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) }).then(r => { if (!r.ok) throw new Error('budget ' + r.status); return r.json(); });

// The model's reply as an object: the whole text, or the first {...} in it (models sometimes add words around it).
export function readJson(txt) {
  const t = String(txt || '').trim(); try { const o = JSON.parse(t); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* look inside */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null;
  try { const o = JSON.parse(t.slice(a, b + 1)); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
}

// ---- who is asking ----
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const utf8 = u8 => new TextDecoder().decode(u8);
function sameText(a, b) { // takes the same time wherever the first difference is
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b)); let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0); return diff === 0;
}
let jwksCache = { url: '', at: 0, keys: [] };
async function jwks(env, fetchImpl, now) {
  const url = env.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/.well-known/jwks.json';
  if (jwksCache.url === url && now - jwksCache.at < 600e3) return jwksCache.keys;
  const r = await fetchImpl(url); if (!r.ok) throw new Error('keys');
  const keys = (await r.json()).keys || []; jwksCache = { url, at: now, keys }; return keys;
}
export const resetKeyCache = () => { jwksCache = { url: '', at: 0, keys: [] }; };
export async function verifyToken(token, env, { fetchImpl = fetch, now = Date.now() } = {}) {
  const parts = String(token || '').split('.'); if (parts.length !== 3) return null;
  let head, claims; try { head = JSON.parse(utf8(b64u(parts[0]))); claims = JSON.parse(utf8(b64u(parts[1]))); } catch { return null; }
  const data = new TextEncoder().encode(parts[0] + '.' + parts[1]), sig = b64u(parts[2]);
  let ok = false;
  if (head.alg === 'HS256' && env.SUPABASE_JWT_SECRET) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SUPABASE_JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('HMAC', k, sig, data);
  } else if (head.alg === 'ES256' || head.alg === 'RS256') {
    const jwk = (await jwks(env, fetchImpl, now)).find(k => k.kid === head.kid && (!k.alg || k.alg === head.alg)); if (!jwk) return null;
    const algo = head.alg === 'ES256' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const k = await crypto.subtle.importKey('jwk', jwk, algo, false, ['verify']);
    ok = await crypto.subtle.verify(head.alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : algo, k, sig, data);
  } else return null; // "none" and every other kind are refused
  if (!ok) return null;
  const iss = env.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1', aud = [].concat(claims.aud || []), t = Math.floor(now / 1000);
  if (claims.iss !== iss || !aud.includes('authenticated') || claims.role !== 'authenticated') return null;
  if (!(claims.exp > t - 30) || (claims.nbf && claims.nbf > t + 30)) return null;
  if (!env.ALLOWED_USER_ID || claims.sub !== env.ALLOWED_USER_ID) return null;
  return { who: 'account', sub: claims.sub };
}
export async function whoIs(req, env, o) {
  const key = req.headers.get('x-l27-key'), auth = req.headers.get('Authorization') || '';
  if (key && env.PREVIEW_KEY && env.PREVIEW_KEY.length >= 24 && sameText(key, env.PREVIEW_KEY)) return { who: 'preview' };
  if (/^Bearer /i.test(auth) && env.SUPABASE_URL) return verifyToken(auth.slice(7).trim(), env, o);
  return null;
}

// ---- the request ----
// Any error past this point still answers with the CORS headers, so the app sees the error and not a network failure.
export async function handle(req, env, opts = {}) {
  try { return await handleInner(req, env, opts); }
  catch { const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean), origin = req.headers.get('Origin') || '';
    return new Response(JSON.stringify({ error: 'AI service error.' }), { status: 500, headers: { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || 'null'), 'Vary': 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } }); }
}
async function handleInner(req, env, { now = Date.now, fetchImpl = fetch } = {}) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('Origin') || '', cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || 'null'), 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, x-l27-key, authorization', 'Access-Control-Expose-Headers': 'x-l27-neurons, x-l27-ms', 'Vary': 'Origin', 'Cache-Control': 'no-store' };
  const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (!allowed.includes(origin)) return json({ error: 'Not allowed.' }, 403);
  const who = await whoIs(req, env, { fetchImpl, now: now() }).catch(() => null);
  if (!who) return json({ error: 'Sign-in needed.' }, 401);
  if (!env.BUDGET?.idFromName) return json({ error: 'Budget store missing.' }, 503);
  const budget = env.BUDGET.get(env.BUDGET.idFromName('level27')), iso = new Date(now()).toISOString(), day = iso.slice(0, 10);
  if (req.method === 'GET' && new URL(req.url).pathname === '/usage') { const u = await budgetCall(budget, 'usage', { day }); return json({ day, ...u, avg_ms: u.done ? Math.round(u.ms / u.done) : null, avg_neurons: u.calls ? Math.round(u.neurons / u.calls) : null }); }
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  let body; try { body = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const { system, question, draft, evidence } = body || {};
  if (typeof question !== 'string' || typeof draft !== 'string' || !Array.isArray(evidence) || question.length > 500 || draft.length > 2000 || JSON.stringify(evidence).length > 12000) return json({ error: 'Bad request.' }, 400);
  const maxN = Math.min(+env.MAX_NEURONS_PER_DAY || 6000, 9000), maxC = +env.MAX_CALLS_PER_DAY || 150, perMin = +env.MAX_CALLS_PER_MINUTE || 10;
  const messages = [{ role: 'system', content: String(system || '').slice(0, 2000) }, { role: 'user', content: JSON.stringify({ question, draft, evidence }) }];
  const worst = estimateNeurons(approxTokens(messages.map(m => m.content).join('')), OUT_MAX);
  const r = await budgetCall(budget, 'reserve', { day, minute: iso.slice(0, 16), worst, maxN, maxC, perMin });
  if (!r.ok) return json({ error: r.reason === 'minute' ? 'Too many questions this minute.' : 'Daily AI limit reached.' }, 429);
  const t0 = now(); let out;
  // No response_format: JSON mode takes a json_schema and only some models support it. The prompt asks for JSON,
  // and the reply is read from the first {...} in the text. The app checks every field again either way.
  try { out = await env.AI.run(MODEL, { messages, max_tokens: OUT_MAX, temperature: 0.2 }); }
  catch (e) { const took = now() - t0; await budgetCall(budget, 'settle', { day, delta: took < 1000 ? -worst : 0, ms: took }); // a call refused at once used nothing; a slow failure keeps its reservation, to stay on the safe side
    const msg = String(e?.message || e), lim = /limit|quota|429|neuron/i.test(msg); return json({ error: lim ? 'Daily AI limit reached.' : 'AI service error.', detail: msg.slice(0, 200) }, lim ? 429 : 502); }
  const ms = now() - t0, u = out?.usage || {}, real = Number.isFinite(+u.neurons) && u.neurons != null ? Math.ceil(+u.neurons) : u.prompt_tokens != null ? estimateNeurons(u.prompt_tokens, u.completion_tokens || 0) : worst;
  await budgetCall(budget, 'settle', { day, delta: real - worst, ms });
  // Newer models answer in the OpenAI shape (choices[0].message.content); older ones in .response.
  const raw = out?.choices?.[0]?.message?.content ?? out?.response, txt = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  const reply = readJson(txt); if (!reply) return json({ error: 'The model did not return JSON.', detail: txt.slice(0, 200) }, 502);
  return json(reply, 200, { 'x-l27-neurons': String(real), 'x-l27-ms': String(ms) });
}
export default { fetch: (req, env) => handle(req, env) };
