// V8 intelligence providers: one small contract for every AI service, a registry, and one place that decides which
// service may answer (or none). Design: next/docs/v8-intelligence-providers.md.
//
// What this file keeps, for every provider at once:
// - The built-in engine (engine.js) always answers first. A provider may only reword that answer, and
//   assistant.js checks every reply before it is shown. Any failure here ends in the built-in answer.
// - Questions about health, money transactions, wallets or anything unsupported never reach a provider, and
//   neither do wallet rows or rows from an imported bank statement (they stay on this device).
// - Nothing is sent unless you chose a provider and it is switched on. The local Ollama provider is written but
//   off: it is never called unless you turn it on yourself, and it only ever talks to this computer (loopback).
// - A fallback never sends your records somewhere wider than the service you chose.
// No dependencies; works in the browser and in node (tests pass their own fetch).
import { endpointProvider, localRules } from './assistant.js';

export const CAPABILITIES = ['chat', 'stream', 'json', 'vision', 'speechIn', 'speechOut'];
/** Where a provider's input goes, from most to least private. A fallback may only move left in this list. */
export const SCOPES = ['device', 'computer', 'cloud'];
/** Intents answered by the built-in engine only, whatever provider is chosen. */
export const LOCAL_ONLY_INTENTS = ['medical', 'transaction', 'unsupported', 'wallets'];
/** Evidence kinds (the part of source_id before the first ':') that never go to any provider. */
export const NEVER_SENT_KINDS = ['wallet', 'import', 'health', 'body'];

const err = (code, message) => Object.assign(new Error(message), { code });
const kindOf = id => String(id || '').split(':')[0];

/**
 * The provider contract. Every provider is a plain object:
 *  {id, name, scope: 'device'|'computer'|'cloud', capabilities: {chat, stream, json, vision, speechIn, speechOut},
 *   limits: {timeoutMs, perDay, maxEvidence}, enabled, available(), complete({system, question, local, bundle, signal})}
 * complete() resolves to {answer, evidence_refs, assumptions, warnings} (or a JSON string of it) and rejects with an
 * Error carrying code: auth | quota | unavailable | timeout. It never returns actions of its own.
 */
export function defineProvider(p) {
  if (!p || typeof p.id !== 'string' || !p.id) throw new Error('A provider needs an id.');
  if (!SCOPES.includes(p.scope)) throw new Error(`Provider ${p.id}: scope must be one of ${SCOPES.join(', ')}.`);
  if (typeof p.complete !== 'function') throw new Error(`Provider ${p.id}: complete() is missing.`);
  const capabilities = Object.fromEntries(CAPABILITIES.map(c => [c, !!p.capabilities?.[c]]));
  const limits = { timeoutMs: 8000, perDay: 20, maxEvidence: 60, ...(p.limits || {}) };
  return Object.freeze({ name: p.id, available: () => true, ...p, enabled: !!p.enabled, capabilities, limits });
}

export function createRegistry(list = []) {
  const map = new Map();
  const reg = {
    register(p) { const d = defineProvider(p); if (d.id === 'local') throw new Error('"local" is the built-in engine.'); map.set(d.id, d); return d; },
    get: id => map.get(id) || null,
    list: () => [...map.values()],
  };
  list.forEach(reg.register);
  return reg;
}

/** The once-for-all privacy gate. Returns null when the request may go to a provider, or the reason it may not. */
export function privacyGate({ intent, bundle = [], imported = false, localOnly = false, purpose = 'ask', allowInAutomations = false } = {}) {
  if (localOnly) return 'local-only mode is on';
  if (imported) return 'it rests on rows from a bank statement you imported';
  if (LOCAL_ONLY_INTENTS.includes(intent)) return `"${intent}" questions are answered on this device only`;
  if (purpose === 'automation' && !allowInAutomations) return 'automations use the built-in rules unless you allow AI for them';
  const blocked = bundle.filter(b => NEVER_SENT_KINDS.includes(kindOf(b?.source_id)));
  if (blocked.length) return `${blocked.length} record(s) of a kind that stays on this device`;
  return null;
}

/** A per-provider daily count, kept on this device (store: {get, set}). */
export function createBudget({ store, today }) {
  const key = id => `l27v8-ai-used:${id}:${today()}`;
  return {
    used: id => +(store.get(key(id)) || 0),
    canSpend(p) { return this.used(p.id) < p.limits.perDay; },
    spend(p) { store.set(key(p.id), this.used(p.id) + 1); },
  };
}

/**
 * Selection order: privacy gate first; then your choice, then the fallbacks you listed (each no wider in scope than
 * your choice); each must be switched on, available, have the capabilities needed and be within its daily budget.
 * If none qualifies, the answer is the built-in engine. Returns {provider, reason, skipped, gated}.
 */
export function selectProvider({ registry, prefs = {}, need = ['chat', 'json'], budget, request = {} }) {
  const skipped = [];
  const gate = privacyGate({ ...request, localOnly: prefs.localOnly, allowInAutomations: prefs.allowInAutomations });
  if (gate) return { provider: localRules, reason: gate, skipped, gated: true };
  const chosen = prefs.choice && prefs.choice !== 'local' ? registry.get(prefs.choice) : null;
  if (!chosen) return { provider: localRules, reason: prefs.choice && prefs.choice !== 'local' ? `no provider called "${prefs.choice}"` : 'built-in rules chosen', skipped };
  const widest = SCOPES.indexOf(chosen.scope);
  const chain = [chosen, ...(prefs.fallbacks || []).map(id => registry.get(id)).filter(Boolean)];
  for (const p of chain) {
    const why = !p.enabled ? 'switched off' : SCOPES.indexOf(p.scope) > widest ? 'would send your records wider than your choice'
      : !p.available() ? 'not available' : need.some(c => !p.capabilities[c]) ? 'lacks ' + need.filter(c => !p.capabilities[c]).join(', ')
      : budget && !budget.canSpend(p) ? "today's limit reached" : null;
    if (!why) return { provider: p, reason: p === chosen ? 'your choice' : 'fallback you listed', skipped };
    skipped.push({ id: p.id, why });
  }
  return { provider: localRules, reason: 'no provider qualified', skipped };
}

/**
 * The router looks like one provider to createAssistant (id, name, available, complete), so the Ask screen can pass it
 * where it passes a provider today. It re-checks privacy, picks a provider, applies that provider's timeout and
 * budget, and turns every failure into a coded error; assistant.js then shows the built-in answer.
 */
export function createRouter({ registry, prefs = () => ({}), budget = null, need = ['chat', 'json'], onPick = () => {} }) {
  let last = null;
  return {
    id: 'router', name: 'Chosen AI service', answeredBy: () => last,
    get timeoutMs() { const c = registry.get(prefs().choice); return c?.enabled ? c.limits.timeoutMs : 8000; },
    available: () => { const c = registry.get(prefs().choice); return !!c && c.enabled && c.available(); },
    async complete(req) {
      const { provider, reason, skipped, gated } = selectProvider({ registry, prefs: prefs(), need, budget, request: { intent: req.intent, bundle: req.bundle, imported: req.imported, purpose: req.purpose } });
      last = provider.id; onPick({ id: provider.id, reason, skipped });
      if (provider === localRules) throw err(gated ? 'local_only' : skipped.some(s => s.why === "today's limit reached") ? 'quota' : 'unavailable', reason);
      const bundle = (req.bundle || []).slice(0, provider.limits.maxEvidence);
      const ctl = new AbortController(), onAbort = () => ctl.abort();
      req.signal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => ctl.abort('timeout'), provider.limits.timeoutMs);
      budget?.spend(provider);
      try { return await provider.complete({ ...req, bundle, signal: ctl.signal }); }
      catch (e) { if (ctl.signal.aborted && !req.signal?.aborted) throw err('timeout', `${provider.name} was too slow.`); throw e.code ? e : err('unavailable', e.message); }
      finally { clearTimeout(timer); req.signal?.removeEventListener('abort', onAbort); }
    },
  };
}

// ---- adapters ----
/** Cloudflare Workers AI through the existing level27-ai Worker (wraps endpointProvider; same request and checks). */
export function workersAiProvider({ url, headers, fetchImpl, perDay = 20 } = {}) {
  const inner = endpointProvider({ url, name: 'Cloudflare Workers AI', headers, fetchImpl });
  return defineProvider({ id: 'workers', name: 'Cloudflare Workers AI', scope: 'cloud', enabled: !!url,
    capabilities: { chat: true, json: true }, limits: { timeoutMs: 8000, perDay },
    available: inner.available, complete: req => inner.complete(req) });
}

const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{2,5}$/;
const REPLY_SCHEMA = { type: 'object', properties: { answer: { type: 'string' }, evidence_refs: { type: 'array', items: { type: 'string' } }, assumptions: { type: 'array', items: { type: 'string' } }, warnings: { type: 'array', items: { type: 'string' } } }, required: ['answer', 'evidence_refs'] };
/**
 * A model running in Ollama on this computer. Written, not tested against a real Ollama. Off by default: it is not
 * available until you switch it on and name a model you pulled, and it refuses any address that is not this computer.
 */
export function ollamaProvider({ baseUrl = 'http://localhost:11434', model = '', enabled = false, think, fetchImpl = globalThis.fetch, timeoutMs = 30000, perDay = 200 } = {}) {
  const base = String(baseUrl).replace(/\/+$/, ''), loop = LOOPBACK.test(base);
  return defineProvider({ id: 'ollama', name: model ? `Ollama on this computer (${model})` : 'Ollama on this computer', scope: 'computer',
    enabled: !!enabled && loop && !!model, capabilities: { chat: true, json: true, stream: true },
    limits: { timeoutMs, perDay },
    available: () => !!enabled && loop && !!model && typeof fetchImpl === 'function',
    async complete({ system, question, local, bundle, signal }) {
      if (!enabled || !loop || !model) throw err('unavailable', 'Ollama is switched off.');
      const body = { model, stream: false, format: REPLY_SCHEMA, keep_alive: '5m', options: { temperature: 0.2, num_predict: 300 },
        messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify({ question, draft: local.answer, evidence: bundle.map(({ source_id, timestamp, excerpt, computed_facts }) => ({ source_id, timestamp, excerpt, computed_facts })) }) }] };
      if (typeof think === 'boolean') body.think = think;
      let res;
      try { res = await fetchImpl(base + '/api/chat', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
      catch (e) { if (e?.name === 'AbortError') throw e; throw err('unavailable', 'Ollama could not be reached on this computer.'); }
      if (res.status === 403) throw err('auth', 'Ollama refused this page (check OLLAMA_ORIGINS).');
      if (res.status === 404) throw err('unavailable', `Ollama has no model "${model}" (pull it first).`);
      if (!res.ok) throw err('unavailable', 'Ollama answered ' + res.status + '.');
      const out = await res.json();
      return out?.message?.content ?? '';
    },
  });
}

/** A check you run by hand from settings once Ollama is on: version, and whether the model is pulled. */
export async function probeOllama({ baseUrl = 'http://localhost:11434', model, fetchImpl = globalThis.fetch }) {
  const base = String(baseUrl).replace(/\/+$/, '');
  if (!LOOPBACK.test(base)) return { ok: false, problem: 'Only an address on this computer is allowed.' };
  try {
    const v = await (await fetchImpl(base + '/api/version')).json();
    const tags = await (await fetchImpl(base + '/api/tags')).json();
    const names = (tags?.models || []).map(m => m.name);
    return { ok: names.includes(model), version: v?.version || null, models: names, problem: names.includes(model) ? null : `Model "${model}" is not pulled.` };
  } catch { return { ok: false, problem: 'Ollama could not be reached on this computer (is it running, and is OLLAMA_ORIGINS set?).' }; }
}

// ---- voice (design seam only; nothing here turns the microphone on) ----
/** What this browser offers. win: window (or a stand-in in tests). */
export function voiceSupport(win = globalThis) {
  const Rec = win?.SpeechRecognition || win?.webkitSpeechRecognition;
  return { speechIn: !!Rec, onDeviceIn: !!(Rec && typeof Rec.available === 'function'), speechOut: !!win?.speechSynthesis };
}
/**
 * May the microphone be used, and how? Browser recognition can send your audio to the browser maker's servers, so it
 * needs your own opt-in (prefs.voiceCloudOk). On-device recognition needs prefs.voiceOn only.
 * Returns {ok, mode: 'on-device'|'browser-cloud'|null, reason}.
 */
export function voiceMode(prefs = {}, support = voiceSupport(), onDeviceReady = false) {
  if (!prefs.voiceOn) return { ok: false, mode: null, reason: 'voice input is off' };
  if (!support.speechIn) return { ok: false, mode: null, reason: 'this browser has no speech input' };
  if (support.onDeviceIn && onDeviceReady) return { ok: true, mode: 'on-device', reason: 'on this device' };
  if (prefs.voiceCloudOk) return { ok: true, mode: 'browser-cloud', reason: "you allowed the browser's speech service" };
  return { ok: false, mode: null, reason: "this browser's speech input may send audio to its maker; allow it first" };
}

/**
 * Spoken answers (V8 step 3). Picks a voice that speaks on this device (localService) for the answer's language, and
 * never an online voice: the answer text would then go to the browser's maker. Returns {voice, reason}; no voice means
 * nothing is read aloud. Pure, so it is tested without a browser.
 */
export function pickLocalVoice(voices = [], lang = 'en') {
  const base = String(lang || 'en').toLowerCase().split('-')[0];
  const local = voices.filter(v => v && v.localService);
  const match = local.find(v => String(v.lang || '').toLowerCase().startsWith(base));
  if (match) return { voice: match, reason: 'on this device' };
  return { voice: null, reason: voices.some(v => String(v.lang || '').toLowerCase().startsWith(base)) ? 'the only voices for this language are made online, so nothing is read aloud' : 'no voice for this language on this device' };
}
/** The text read aloud: the checked answer only, never the evidence, drafts or record ids. */
export const speechText = response => String(response?.answer || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
