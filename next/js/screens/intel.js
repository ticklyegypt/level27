// V3 Personal Intelligence workspace (preview only). Ask about your own records, see the records behind every answer,
// and turn drafted plans into tasks only after you tick and confirm them. Not available in the account: it runs on
// the demo data until V3 is approved and connected.
import { state, update } from '../core/store.js';
import { today, niceDate } from '../core/time.js';
import { uid } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, banner, chip } from '../ui/components.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { SUGGESTED, applyDrafts, answer as engineAnswer } from '../intel/engine.js';
import { SOURCES, LOCKED_OUT, DEFAULT_SOURCES } from '../intel/contracts.js';
import { createAssistant, localRules, mockProvider, liveCheck } from '../intel/assistant.js';
import { visibleInsights, setInsightState } from '../intel/insights.js';
import { createRegistry, createRouter, createBudget, defineProvider, workersAiProvider, pickLocalVoice, speechText, voiceSupport, voiceMode } from '../intel/providers.js';

export const title = 'Ask Level 27';
const KEY = 'l27v3-intel', LABEL = { tasks: 'Tasks', money: 'Money', savings: 'Savings', career: 'Career', projects: 'Projects', checkins: 'Check-ins', notes: 'Day notes', health: 'Health and body' };
const PERIODS = [['auto', 'From the question'], ['today', 'Today'], ['this_week', 'This week'], ['last_week', 'Last week'], ['this_month', 'This month'], ['last_month', 'Last month'], ['this_year', 'This year'], ['last_year', 'Last year'], ['custom', 'Pick dates']];
// Kept under the demo's own storage key, so it sits with the sample data and is cleared with it.
const NS = 'l27v2:demo:', store = { get: k => { try { return JSON.parse(localStorage.getItem(NS + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* storage full or off */ } } };
const loadPrefs = () => ({ sources: DEFAULT_SOURCES, period: 'auto', from: '', to: '', localOnly: true, provider: 'local', retention: 'session', dailyLimit: 20, voiceOut: false, voiceIn: false, voiceCloudOk: false, ...(store.get(KEY + ':prefs') || {}) });
// The preview's AI key: only you hold it. It is kept in this browser's sample-data storage and cleared with it.
const aiKey = () => store.get(KEY + ':aikey') || '';
let prefs = loadPrefs(), conv = loadConv(), busy = null, openWhy = new Set();
// Workers AI is used only when its Worker address is set (after you set it up); the built-in answer is always the fallback.
// The private trial holds your own records, so it never uses the cloud AI.
const AI_URL = typeof window !== 'undefined' && !new URLSearchParams(window.location?.search || '').has('trial') ? window.L27_PREVIEW?.aiUrl || window.L27_CONFIG?.aiUrl || '' : '';
// In the account, the AI service checks your Level 27 sign-in (the Worker verifies the token's signature, expiry and
// that it is your account). In a preview, it takes the AI key you saved on that device instead.
async function aiHeaders() {
  if (document.body?.dataset?.mode === 'account') {
    const acc = await import('../core/account.js'), { data } = await acc.client().auth.getSession(), t = data?.session?.access_token;
    return t ? { Authorization: 'Bearer ' + t } : {};
  }
  const k = aiKey(); return k ? { 'x-l27-key': k } : {};
}
// V8: every AI service goes through one router. It re-checks privacy for each question (local-only mode, imported bank
// rows, health, money-movement and wallet questions stay on this device), keeps each service's daily count and timeout,
// and answers with the built-in rules whenever nothing qualifies.
const sample = mockProvider('faithful', 400);
const registry = createRegistry([
  defineProvider({ id: 'mock', name: sample.name, scope: 'device', enabled: true, capabilities: { chat: true, json: true }, limits: { perDay: 200 }, available: sample.available, complete: sample.complete }),
  ...(AI_URL ? [workersAiProvider({ url: AI_URL, headers: aiHeaders, perDay: 20 })] : []),
]);
let lastPick = null;
const SCOPE_WORDS = { device: 'this device', computer: 'this computer', cloud: 'online' };
const whoAnswered = id => { const p = registry.get(id); return p ? `${p.name}, ${SCOPE_WORDS[p.scope]}` : ''; };
const router = createRouter({ registry, prefs: () => ({ choice: prefs.provider, localOnly: prefs.localOnly, fallbacks: [] }), budget: createBudget({ store, today }), onPick: p => { lastPick = p; } });
const pickProvider = () => (prefs.localOnly || prefs.provider === 'local' ? localRules : router);
const assistant = createAssistant({ getState: state, today, provider: pickProvider(), store,
  settings: { get localOnly() { return prefs.localOnly; }, get dailyLimit() { return prefs.dailyLimit; }, timeoutMs: 8000 } });

function loadConv() {
  if (prefs.retention === 'session') return [];
  const keep = prefs.retention === '30d' ? 30 : 7, cut = Date.now() - keep * 864e5;
  return (store.get(KEY + ':conv') || []).filter(m => m.at >= cut);
}
function saveConv() { if (prefs.retention !== 'session') store.set(KEY + ':conv', conv.slice(-60)); else store.set(KEY + ':conv', []); }
function savePrefs() { store.set(KEY + ':prefs', prefs); assistant.setProvider(pickProvider()); }

const last = () => [...conv].reverse().find(m => m.role === 'assistant' && m.response);
// The assistant already adds a warning for each fallback, so only the cached answer needs a note of its own.
const stateNote = m => (m?.state === 'cached' ? 'Same records as before, so this is the saved answer.' : '');

function evidenceList(m) {
  if (!m?.bundle?.length) return empty('info', 'No records behind this answer', m?.response?.warnings?.includes('evidence missing') ? 'There were no records for that period.' : 'This answer needed no records, or the data it needs is turned off.');
  return `<div class="list">${m.bundle.map(b => `<div class="item"><div class="grow"><b>${esc(b.excerpt || b.source_id)}</b><div class="xs mute">${esc(b.source_id)}${b.timestamp ? ' \u00b7 ' + esc(niceDate(b.timestamp.length === 10 ? b.timestamp : b.timestamp + '-01')) : ''} \u00b7 revision ${esc(b.revision)}</div>${Object.keys(b.computed_facts || {}).length ? `<div class="xs">${Object.entries(b.computed_facts).filter(([, v]) => v != null).map(([k, v]) => esc(k.replace(/_/g, ' ') + ': ' + v)).join(' \u00b7 ')}</div>` : ''}</div></div>`).join('')}</div>`;
}
function drafts(m) {
  const d = m.response.draft_actions; if (!d.length || m.draftsDone) return m.draftsDone ? `<p class="note">${esc(m.draftsDone)}</p>` : '';
  return `<form id="iq-drafts" class="col" style="margin-top:12px"><p class="sm"><b>Drafts.</b> Nothing changes until you tick and confirm.</p>${d.map(x => `<div class="row nowrap" style="align-items:flex-start;gap:8px"><input type="checkbox" name="pick" value="${esc(x.id)}" aria-label="Use draft: ${esc(x.title)}" style="margin-top:12px"><div class="grow col" style="gap:4px"><input class="input" name="t-${esc(x.id)}" value="${esc(x.title)}" maxlength="140" aria-label="Title"><div class="row nowrap" style="gap:8px"><input class="input" type="date" name="d-${esc(x.id)}" value="${esc(x.date)}" aria-label="Day"><span class="xs mute">${esc(x.type === 'move_task' ? 'Move existing task' : 'New task')} \u00b7 ${esc(x.reason || '')}</span></div></div></div>`).join('')}<div class="row"><button class="btn pri" type="submit">Add the ticked ones</button><button class="btn ghost" type="button" data-act="iq-discard">Discard drafts</button></div><small class="err" role="alert" hidden>Tick at least one draft.</small></form>`;
}
function message(m, i) {
  if (m.role === 'user') return `<div class="iq-q"><b>You</b><p>${esc(m.text)}</p></div>`;
  if (!m.response) return `<div class="iq-a"><b>Level 27</b><p class="mute">${esc(m.text || 'Stopped.')}</p></div>`;
  const r = m.response;
  return `<div class="iq-a" id="iq-m${i}"><div class="row nowrap"><b class="grow">Level 27</b>${chip(m.source === 'local' ? 'Built-in answer' : 'AI, checked', m.source === 'local' ? '' : 'info')}${m.source !== 'local' && whoAnswered(m.source) ? `<span class="xs mute" style="margin-left:6px">${esc(whoAnswered(m.source))}</span>` : ''}</div><p>${esc(r.answer)}</p>
    ${r.assumptions.map(a => `<p class="xs mute">${esc(a)}</p>`).join('')}${[...r.warnings.filter(w => !['evidence missing', 'data excluded'].includes(w)), stateNote(m)].filter(Boolean).map(w => `<p class="xs" style="color:var(--warn-ink,#8A4B00)">${esc(w)}</p>`).join('')}
    <button class="btn sm ghost" data-act="iq-evidence" data-i="${i}">${icon('list')} Evidence (${m.bundle.length})</button>${canSpeak() && prefs.voiceOut ? ` <button class="btn sm ghost" data-act="iq-speak" data-i="${i}">Read aloud</button> <button class="btn sm ghost" data-act="iq-stopspeak">Stop</button>` : ''}${i === conv.length - 1 ? drafts(m) : ''}</div>`;
}
function insightsCard(S, T) {
  const xs = visibleInsights(S, T);
  return card('Insights', xs.length ? `<div class="list">${xs.map(x => `<div class="item col" style="align-items:stretch"><div class="row nowrap"><b class="grow">${esc(x.title)}</b>${chip(x.kind)}</div>${openWhy.has(x.id) ? `<p class="sm">${esc(x.why)}</p><p class="xs mute">Records: ${esc(x.evidence_refs.join(', ') || 'none')}</p>` : ''}<div class="row" style="gap:6px"><button class="btn sm ghost" data-act="iq-why" data-id="${esc(x.id)}" aria-expanded="${openWhy.has(x.id)}">Why</button><button class="btn sm ghost" data-act="iq-ins" data-v="dismiss" data-id="${esc(x.id)}">Dismiss</button><button class="btn sm ghost" data-act="iq-ins" data-v="irrelevant" data-id="${esc(x.id)}">Not relevant</button><button class="btn sm ghost" data-act="iq-ins" data-v="later" data-id="${esc(x.id)}">Review later</button></div></div>`).join('')}</div>` : empty('spark', 'Nothing to point out', 'Insights appear when your records show a pattern worth a look.'), { icon: 'spark' });
}
function settingsCard() {
  return card('What it may use', `<form id="iq-set" class="col" style="gap:10px">
    <fieldset class="col" style="border:0;padding:0;margin:0;gap:6px"><legend class="sm"><b>Records</b></legend><div class="row" style="gap:10px">${SOURCES.map(s => `<label class="row nowrap" style="gap:6px"><input type="checkbox" name="src" value="${s}" ${LOCKED_OUT.includes(s) ? 'disabled' : prefs.sources.includes(s) ? 'checked' : ''}> ${esc(LABEL[s])}${LOCKED_OUT.includes(s) ? ' (never used)' : ''}</label>`).join('')}</div></fieldset>
    <label class="field"><span>Period</span><select class="input" name="period">${PERIODS.map(([k, l]) => `<option value="${k}" ${prefs.period === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="row nowrap" style="gap:8px" ${prefs.period === 'custom' ? '' : 'hidden'} id="iq-custom"><label class="field grow"><span>From</span><input class="input" type="date" name="from" value="${esc(prefs.from)}"></label><label class="field grow"><span>To</span><input class="input" type="date" name="to" value="${esc(prefs.to)}"></label></div>
    <label class="row nowrap" style="gap:8px"><input type="checkbox" name="localOnly" ${prefs.localOnly ? 'checked' : ''}> On this device only (no AI service is called)</label>
    <label class="field"><span>AI service when allowed</span><select class="input" name="provider" ${prefs.localOnly ? 'disabled' : ''}><option value="local" ${prefs.provider === 'local' ? 'selected' : ''}>None: built-in rules</option><option value="mock" ${prefs.provider === 'mock' ? 'selected' : ''}>Sample AI (test stand-in, no network) · this device</option><option value="workers" ${prefs.provider === 'workers' ? 'selected' : ''} ${AI_URL ? '' : 'disabled'}>Cloudflare Workers AI · online${AI_URL ? '' : ' (not set up yet)'}</option></select></label>
    ${AI_URL ? `<div class="row nowrap" style="gap:8px;align-items:flex-end"><label class="field grow"><span>Your AI key</span><input class="input" id="iq-key" type="password" autocomplete="off" enterkeyhint="done" placeholder="${aiKey() ? 'Saved on this device' : 'Paste the key you set up'}"></label><button class="btn sm" type="button" data-act="iq-savekey">Save key</button>${aiKey() ? '<button class="btn sm ghost" type="button" data-act="iq-forgetkey">Forget key</button>' : ''}</div><p class="xs mute">Without your key, the AI service refuses every question and you get the built-in answer.</p>${aiKey() ? '<button class="btn sm ghost" type="button" data-act="iq-aitest">Test the AI service</button><p class="xs mute">About 17 calls on sample data: speed, usage, the key check and the per-minute limit.</p>' : ''}` : ''}
    ${canListen() ? `<label class="row nowrap" style="gap:8px"><input type="checkbox" name="voiceIn" ${prefs.voiceIn ? 'checked' : ''}> Voice input: a Speak button fills the question box (you still tap Ask)</label><label class="row nowrap" style="gap:8px;margin-left:24px"><input type="checkbox" name="voiceCloudOk" ${prefs.voiceCloudOk ? 'checked' : ''} ${prefs.voiceIn ? '' : 'disabled'}> Also allow the browser's speech service when this device can't listen on its own (it may send your voice to the browser's maker)</label>` : ''}
    ${canSpeak() ? `<label class="row nowrap" style="gap:8px"><input type="checkbox" name="voiceOut" ${prefs.voiceOut ? 'checked' : ''}> Read answers aloud when I tap Read aloud (a voice on this device only; the records are never read)</label>` : ''}
    <label class="field"><span>Keep conversations</span><select class="input" name="retention"><option value="session" ${prefs.retention === 'session' ? 'selected' : ''}>Until I leave this screen</option><option value="7d" ${prefs.retention === '7d' ? 'selected' : ''}>7 days, on this device</option><option value="30d" ${prefs.retention === '30d' ? 'selected' : ''}>30 days, on this device</option></select></label>
    <p class="xs mute">Conversations stay on this device and are never synced. Health and body records are never read. ${AI_URL ? 'Workers AI runs on the free plan with a daily limit; past it, you get the built-in answer.' : 'No AI service is set up in this preview.'}</p>
    <button class="btn ghost sm" type="button" data-act="iq-forget">Forget conversations</button></form>`, { icon: 'lock' });
}

export function render(S) {
  const T = today(), lastMsg = last(), wide = typeof matchMedia === 'function' && matchMedia('(min-width: 1000px)').matches;
  const convHtml = conv.length ? conv.map(message).join('') : `<p class="mute">Ask about your tasks, money, savings, career or projects. Every answer shows the records it used.</p>`;
  const ask = `<form id="iq-form" class="col" style="margin-top:12px"><label class="field"><span>Your question</span><input class="input" name="q" maxlength="500" autocomplete="off" placeholder="What did I finish this week?"></label><small class="err" role="alert" hidden>Type a question.</small><div class="row"><button class="btn pri" type="submit" ${busy ? 'disabled' : ''}>Ask</button>${canListen() && prefs.voiceIn ? ' <button class="btn ghost" type="button" data-act="iq-mic">Speak</button>' : ''}${busy ? '<button class="btn ghost" type="button" data-act="iq-cancel">Cancel</button><span class="sm mute" role="status">Working\u2026</span>' : ''}</div></form>
    <div class="row" style="gap:6px;margin-top:10px" aria-label="Suggested questions">${SUGGESTED.map(q => `<button class="btn sm ghost" data-act="iq-suggest" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
  const left = card('Conversation', `<div class="col" style="gap:12px" aria-live="polite">${convHtml}</div>${ask}`, { icon: 'spark' });
  const right = card('Evidence', lastMsg ? evidenceList(lastMsg) : empty('list', 'Nothing yet', 'The records behind each answer show here.'), { icon: 'list', id: 'iq-evidence' });
  return pageHead('Ask Level 27', 'Preview of V3 \u00b7 sample data only', '<a class="btn ghost" href="#/you">' + icon('back') + ' You</a>')
    + banner('info', 'Preview', prefs.localOnly ? 'This runs on the sample data in this browser. It is not connected to your account, and nothing leaves this device.' : 'This runs on the sample data in this browser and is not connected to your account. With the AI service on, each question and its sample records go to your Cloudflare Worker.')
    + `<div class="grid">${left}${wide ? right : ''}${insightsCard(S, T)}${settingsCard()}</div>`;
}

async function ask(q) {
  q = String(q || '').trim(); if (!q || busy) return;
  const req = { request_id: uid(), query: q, allowed_sources: prefs.sources, locale: 'en-EG' };
  if (prefs.period === 'custom' && prefs.from && prefs.to) req.period = { from: prefs.from, to: prefs.to };
  else if (prefs.period !== 'auto' && prefs.period !== 'custom') req.period_kind = prefs.period;
  conv.push({ role: 'user', text: q, at: Date.now() });
  busy = new AbortController(); rerender();
  try {
    const out = await assistant.ask(req, { signal: busy.signal });
    if (out.meta.state === 'cancelled') conv.push({ role: 'assistant', text: 'Stopped. Ask again when you\u2019re ready.', at: Date.now() });
    else conv.push({ role: 'assistant', response: out.response, bundle: out.bundle, state: out.meta.state, source: out.meta.source, at: Date.now() });
  } catch (e) { conv.push({ role: 'assistant', text: e.message || 'Something went wrong. Try again.', at: Date.now() }); }
  finally { busy = null; saveConv(); rerender(); }
}
function rerender() { dispatchEvent(new Event('hashchange')); }
const canListen = () => typeof window !== 'undefined' && voiceSupport(window).speechIn;
const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';

export function bind(root) {
  const f = root.querySelector('#iq-form');
  if (f) f.onsubmit = e => { e.preventDefault(); const v = f.elements.namedItem('q').value; if (!v.trim()) { f.querySelector('.err').hidden = false; return; } ask(v); };
  const s = root.querySelector('#iq-set');
  // The key box sits in this form too: leaving it (as a tap on Save key does on a phone) must not redraw the form and empty it.
  if (s) s.onchange = e => { if (e?.target?.id === 'iq-key') return; const el = s.elements; prefs = { ...prefs, sources: [...s.querySelectorAll('[name=src]:checked')].map(x => x.value), period: el.namedItem('period').value, from: el.namedItem('from').value, to: el.namedItem('to').value, localOnly: el.namedItem('localOnly').checked, provider: el.namedItem('provider').value, voiceOut: el.namedItem('voiceOut') ? el.namedItem('voiceOut').checked : prefs.voiceOut, voiceIn: el.namedItem('voiceIn') ? el.namedItem('voiceIn').checked : prefs.voiceIn, voiceCloudOk: el.namedItem('voiceIn')?.checked && el.namedItem('voiceCloudOk') ? el.namedItem('voiceCloudOk').checked : false, retention: el.namedItem('retention').value }; savePrefs(); saveConv(); rerender(); };
  const d = root.querySelector('#iq-drafts');
  if (d) d.onsubmit = e => { e.preventDefault(); const m = last(), picked = [...d.querySelectorAll('[name=pick]:checked')].map(x => x.value); if (!picked.length) { d.querySelector('.err').hidden = false; return; }
    const edited = m.response.draft_actions.map(x => ({ ...x, title: d.elements.namedItem('t-' + x.id).value, date: d.elements.namedItem('d-' + x.id).value }));
    openSheet({ title: 'Add these to your plan?', body: `<ul>${edited.filter(x => picked.includes(x.id)).map(x => `<li>${esc(x.title)}, ${esc(niceDate(x.date))}${x.type === 'move_task' ? ' (moved)' : ''}</li>`).join('')}</ul><p class="sm mute">The drafts you didn't tick are left out.</p>`, foot: '<button class="btn ghost" data-close>Back</button><button class="btn pri grow" id="iq-confirm">Add to plan</button>',
      init: el => { el.querySelector('#iq-confirm').onclick = () => { let n = 0; update(st => { n = applyDrafts(st, edited, picked, today(), uid); }); m.draftsDone = `${n} added to your plan. The rest were left out.`; saveConv(); closeSheet(true); toast(`${n} added`); rerender(); }; } }); };
}

export const actions = {
  'iq-suggest': el => ask(el.dataset.q),
  'iq-cancel': () => busy?.abort(),
  'iq-speak': el => {
    const m = conv[+el.dataset.i]; if (!m?.response || !canSpeak() || !prefs.voiceOut) return;
    const { voice, reason } = pickLocalVoice(speechSynthesis.getVoices(), document.documentElement.lang || 'en');
    if (!voice) { toast('Nothing read aloud: ' + reason); return; }
    speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(speechText(m.response)); u.voice = voice; u.lang = voice.lang; speechSynthesis.speak(u);
  },
  'iq-mic': async () => {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition; if (!Rec || !prefs.voiceIn) return;
    const lang = document.documentElement.lang || 'en-US';
    let onDevice = false;
    if (typeof Rec.available === 'function') { try { onDevice = (await Rec.available({ langs: [lang], processLocally: true })) === 'available'; } catch { onDevice = false; } }
    const mode = voiceMode({ voiceOn: prefs.voiceIn, voiceCloudOk: prefs.voiceCloudOk }, voiceSupport(window), onDevice);
    if (!mode.ok) { toast('Not listening: ' + mode.reason); return; }
    const r = new Rec(); r.lang = lang; r.interimResults = false; r.maxAlternatives = 1; if (mode.mode === 'on-device') r.processLocally = true;
    // The words only fill the box. Voice never asks, sends or confirms anything by itself.
    r.onresult = e => { const box = document.querySelector('#iq-form [name=q]'); if (box) { box.value = String(e.results?.[0]?.[0]?.transcript || '').slice(0, 500); box.focus(); } };
    r.onerror = e => toast('Voice input stopped: ' + (e.error || 'it did not work'));
    r.start(); toast(mode.mode === 'on-device' ? 'Listening on this device' : "Listening through the browser's speech service");
  },
  'iq-stopspeak': () => { if (canSpeak()) speechSynthesis.cancel(); },
  'iq-evidence': el => { const m = conv[+el.dataset.i]; openSheet({ title: 'Evidence', wide: true, body: evidenceList(m) }); },
  'iq-discard': () => { const m = last(); if (m) { m.draftsDone = 'Drafts discarded. Nothing was changed.'; saveConv(); rerender(); } },
  'iq-savekey': () => { const v = document.getElementById('iq-key')?.value.trim() || ''; if (v.length < 24) { toast('That key is too short'); return; } store.set(KEY + ':aikey', v); assistant.clearCache(); toast('Key saved on this device'); rerender(); },
  'iq-forgetkey': () => { store.set(KEY + ':aikey', ''); assistant.clearCache(); toast('Key forgotten'); rerender(); },
  'iq-aitest': async el => {
    if (!AI_URL || !aiKey()) return;
    // The service allows 10 questions a minute and the test uses them all, so a second run in the same minute is held back.
    const waitS = Math.ceil((65e3 - (Date.now() - (+store.get(KEY + ':aitestAt') || 0))) / 1000);
    if (waitS > 0) { toast(`Wait ${waitS} seconds: the last test used this minute's questions.`); return; }
    store.set(KEY + ':aitestAt', Date.now()); el.disabled = true; el.textContent = 'Testing\u2026';
    const S = state(), T = today(), samples = SUGGESTED.slice(0, 4).map(q => { const r = engineAnswer(S, { query: q }, T); return { question: q, draft: r.response.answer, evidence: r.bundle.map(({ source_id, timestamp, excerpt, computed_facts }) => ({ source_id, timestamp, excerpt, computed_facts })) }; });
    let res; try { res = await liveCheck({ url: AI_URL, key: aiKey(), samples }); } catch (e) { res = { error: String(e?.message || e) }; }
    el.disabled = false; el.textContent = 'Test the AI service';
    if (res.error) { openSheet({ title: 'AI service test', body: `<p class="sm">The test couldn't reach the service: ${esc(res.error)}</p>` }); return; }
    const sm = res.summary, u = res.usage || {};
    openSheet({ title: 'AI service test', body: `<div class="col" style="gap:6px">
      <p class="sm"><b>Key check:</b> ${sm.authOk ? 'requests with no key or a wrong key were refused.' : `not as expected (no key: ${res.noKey}, wrong key: ${res.wrongKey}).`}</p>
      <p class="sm"><b>Answers:</b> ${sm.answered} of ${res.calls.length} came back${res.calls.some(c => !c.ok) ? ` (the others answered ${[...new Set(res.calls.filter(c => !c.ok).map(c => c.status === 0 ? 'no reply' : c.status))].join(', ')})` : ''}${sm.avgMs != null ? `, ${sm.avgMs} ms on average in this browser` : ''}${sm.avgNeurons != null ? `, about ${sm.avgNeurons} Neurons each` : ''}.</p>
      ${res.calls.find(c => c.error) ? `<p class="xs mute">What the service said: ${esc(res.calls.find(c => c.error).error)}</p>` : ''}
      <p class="sm"><b>Per-minute limit:</b> of ${res.burst.sent} sent at once, ${res.burst.ok} answered and ${res.burst.limited} were held back${res.burst.other ? `, ${res.burst.other} failed` : ''}.</p>
      <p class="sm"><b>Today so far:</b> ${u.calls ?? '?'} calls, ${u.neurons ?? '?'} Neurons of the 6,000 daily cap${u.avg_ms != null ? `, ${u.avg_ms} ms average AI time` : ''}.</p>
      <p class="xs mute">Sample data only. Your free allowance is 10,000 Neurons a day; this test used a small part of it. It uses a whole minute's questions, so wait a minute before running it again.</p></div>` });
  },
  'iq-forget': () => { conv = []; store.set(KEY + ':conv', []); assistant.clearCache(); toast('Conversations forgotten'); rerender(); },
  'iq-why': el => { const id = el.dataset.id; openWhy.has(id) ? openWhy.delete(id) : openWhy.add(id); rerender(); },
  'iq-ins': el => { update(st => { setInsightState(st, el.dataset.id, el.dataset.v, today()); }); toast({ dismiss: 'Dismissed', irrelevant: 'Marked not relevant', later: 'Back in 3 days' }[el.dataset.v]); }
};
