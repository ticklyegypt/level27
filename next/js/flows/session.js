// Phase 5 workout mode. Guided (one set at a time, with timers) or manual (type what you did). Every change is saved at
// once, so a session survives closing the app. Rest never starts the next set by itself. Stopping keeps what you did.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, shortDate, dow } from '../core/time.js';
import { uid, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { banner, seg } from '../ui/components.js';
import { figure } from '../ui/figures.js';
import { EX, SLOTS, SESSIONS, SYMPTOMS, STAGES, SAFE_XP, steadyBonus, training, programOn, planSession, planTemplate, readiness, upcoming, fits, setsDone, setsPlanned, exStatus, lastPerf, running } from '../calc/training.js';
import { day, putDay, xpAdd, isLong, newDay } from '../screens/shared.js';

const now = () => Date.now();
export const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const ref = x => x.status === 'paused' ? x.pauseAt : now();
export const totalMs = x => ref(x) - x.startedAt - (x.pausedMs || 0);
const unit = e => e.kind === 'hold' ? 's' : e.kind === 'mins' ? 'min' : '';
export const target = e => `${e.lo} to ${e.hi}${e.kind === 'hold' ? ' seconds' : e.kind === 'mins' ? ' minutes' : ''}${e.side ? ' each side' : ''}`;
const SAY = { full: ['Ready for the full session', 'ok'], light: ['A lighter session fits today', 'info'], rest: ['Today looks like a day to rest', 'warn'], stop: ["Don't train today", 'danger'] };
export const STOP_TEXT = 'Stop now, sit or lie down and rest. If chest pain, fainting or trouble breathing doesn\u2019t pass within a few minutes, call 123 for an ambulance. Tell a doctor before you train again.';

let audio = null;
function alertEnd(t) {
  if (t.vibrate) try { navigator.vibrate?.([200, 100, 200]); } catch { /* not on this device */ }
  if (t.sound) try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.15, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.5); } catch { /* no sound here */ }
}
const put = (id, fn) => update(st => { const x = st.sessions[id]; if (x) fn(x, st); });

/** Before a session: how you slept and feel, and any warning signs. Then start full, lighter, or move it. */
/** The day's readiness answers, kept on the day so the recovery center can show them. */
const keepCheck = (T, r0, r, o = {}) => putDay(T, x => { x.ready = { sleep: r0.sleep, energy: r0.energy, sore: r0.sore, demanding: r0.demanding, symptoms: r0.symptoms.length, advice: r.advice, at: now(), ...o }; });
/** Thanks for a safe choice (resting when advised, or stopping when unwell): once a day at most. */
export const safeXP = (st, T) => { const x = st.days[T] ||= newDay(T); if (x.safe) return 0; x.safe = true; xpAdd(x, 'body', SAFE_XP); return SAFE_XP; };
/** A warning sign pauses the program until a doctor's clearance is recorded again. */
const pauseForSign = (st, T, why) => { const t = training(st); if (t.cleared) st.training = { ...t, paused: { on: T, why } }; };
export function openReadiness(key, date = today(), o = {}) {
  const S = state(), T = today(), d = day(T), t = training(S), tpl = key === 'X' ? S.templates?.[o.tpl] : null;
  if (key === 'X' && !tpl) return toast('That template is no longer here');
  const plan = o.checkin ? { name: 'Readiness check-in', focus: 'How you feel today', ex: [] } : tpl ? planTemplate(S, { ...tpl, id: o.tpl }) : planSession(S, key);
  const r0 = { sleep: d.sleep ?? null, energy: d.ready?.energy || 'ok', sore: d.ready?.sore || 'none', demanding: d.ready?.demanding ?? isLong(T), symptoms: [], mode: 'guided' };
  openSheet({ title: o.checkin ? 'Readiness check-in' : `Before ${plan.name}`, wide: true, body: '<div id="rd"></div>', init: el => {
    const box = el.querySelector('#rd');
    const draw = () => { const r = readiness(r0), [say, cls] = SAY[r.advice], nx = upcoming({ ...state(), training: { ...t, moved: null } }, addDays(T, 1), 1, isLong)[0];
      box.innerHTML = `<p class="sm mute">${o.checkin ? 'A quick check of sleep, energy and soreness. It helps plan your next session and shows in your recovery history.' : `${esc(plan.focus)}. About ${plan.ex.length > 2 ? '30' : '25'} minutes.`}${t.cleared?.limits ? ` Your doctor's note: ${esc(t.cleared.limits)}.` : ''}</p>
        <div class="grid2" style="margin-top:10px"><label class="field"><span>Sleep last night (hours)</span><input class="input" id="rd-sleep" inputmode="decimal" value="${r0.sleep ?? ''}" placeholder="From your watch"></label>
        <div class="field"><span>A demanding day?</span>${seg('Demanding day', [['no', 'No'], ['yes', 'Yes']], r0.demanding ? 'yes' : 'no')}</div></div>
        <div class="field" style="margin-top:10px"><span>Energy</span>${seg('Energy', [['fresh', 'Fresh'], ['ok', 'OK'], ['tired', 'Tired'], ['very', 'Very tired']], r0.energy)}</div>
        <div class="field" style="margin-top:10px"><span>Soreness from training</span>${seg('Soreness', [['none', 'None'], ['some', 'A bit'], ['alot', 'A lot']], r0.sore)}</div>
        <fieldset class="field" style="margin-top:12px;border:0;padding:0"><legend class="sm"><b>Any of these today, at rest or when active?</b></legend>${SYMPTOMS.map((s, i) => `<label class="row nowrap sm" style="margin-top:6px"><input type="checkbox" data-sym="${i}" ${r0.symptoms.includes(i) ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</fieldset>
        <div style="margin-top:14px">${banner(r.advice === 'stop' ? 'alert' : r.advice === 'full' ? 'check' : 'info', say, r.advice === 'stop' ? STOP_TEXT.replace('Stop now, sit or lie down and rest. ', 'Rest today. ') : r.why.length ? `Because of: ${r.why.join(', ').toLowerCase()}.` : 'Sleep, energy and soreness look fine.', '', cls)}</div>
        ${r.advice === 'stop' ? `<button class="btn pri block" data-go="sign" style="margin-top:12px">Rest today and pause training</button><p class="xs mute" style="margin-top:6px">Training stays paused until you record a doctor’s clearance again. Ticked by mistake? Untick it above.</p>` : o.checkin ? `<button class="btn pri block" data-go="save" style="margin-top:12px">Save check-in</button>${r.advice === 'rest' ? '<p class="xs mute" style="margin-top:6px">Resting today is a good choice. It earns the same small thanks as a session would, once a day.</p>' : ''}` : `<div class="field" style="margin-top:12px"><span>How to run it</span>${seg('Mode', [['guided', 'Guided, set by set'], ['manual', 'Manual, type what you did']], r0.mode)}</div>
        <div class="col" style="gap:8px;margin-top:12px">${r.advice === 'rest' ? `<button class="btn pri block" data-go="rest">${nx && key !== 'X' ? `Rest today, move it to ${esc(niceDate(nx.date))}` : 'Rest today'}</button>` : ''}
        <button class="btn ${r.advice === 'full' ? 'pri' : r.advice === 'light' ? '' : 'ghost'} block" data-go="full">Start the full session</button>
        <button class="btn ${r.advice === 'light' ? 'pri' : ''} block" data-go="light">Start a lighter version (one set fewer)</button></div>`}`;
      box.querySelector('#rd-sleep').onchange = e => { const v = e.target.value.trim(); r0.sleep = v === '' || !(+v >= 0 && +v <= 16) ? null : +v; draw(); };
      box.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { const n = g.getAttribute('aria-label'), v = b.dataset.v; if (n === 'Energy') r0.energy = v; else if (n === 'Soreness') r0.sore = v; else if (n === 'Mode') r0.mode = v; else r0.demanding = v === 'yes'; draw(); }));
      box.querySelectorAll('[data-sym]').forEach(c => c.onchange = () => { const i = +c.dataset.sym; r0.symptoms = c.checked ? [...r0.symptoms, i] : r0.symptoms.filter(x => x !== i); draw(); });
      box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const g = b.dataset.go;
        if (g === 'sign') { keepCheck(T, r0, r); update(st => { pauseForSign(st, T, 'You noted a warning sign before a session.'); safeXP(st, T); }); closeSheet(true); toast('Rest today. Training is paused'); return; }
        if (g === 'save') { keepCheck(T, r0, r); if (r.advice === 'rest') update(st => { safeXP(st, T); }); closeSheet(true); toast('Check-in saved'); return; }
        if (g === 'rest') { keepCheck(T, r0, r, { rested: true }); update(st => { if (nx && key !== 'X') { const t1 = training(st); st.training = { ...t1, moved: { key, date: nx.date }, postponed: [...(t1.postponed || []), { key, from: T, to: nx.date, at: now() }].slice(-20) }; } safeXP(st, T); }); closeSheet(true); toast(nx && key !== 'X' ? `Rest today. Moved to ${niceDate(nx.date)}` : 'Rest today'); return; }
        keepCheck(T, r0, r); const id = startSession(key, { light: g === 'light', mode: r0.mode, tpl: tpl ? { ...tpl, id: o.tpl } : null, readiness: { sleep: r0.sleep, energy: r0.energy, sore: r0.sore, demanding: r0.demanding, advice: r.advice } }); if (id) openRunner(id); });
    }; draw(); } });
}
export function startSession(key, o = {}) {
  const S0 = state(); if (!programOn(S0)) { toast('The training program is off until medical clearance is recorded'); return null; }
  const busy = running(S0); if (busy) return busy.id;
  const id = 's' + uid(), T = today(), plan = key === 'X' ? planTemplate(S0, o.tpl, { light: o.light }) : planSession(S0, key, { light: o.light }), at = now();
  update(st => { st.sessions ||= {}; st.sessions[id] = { date: T, key, name: plan.name, tpl: plan.tpl || null, strength: plan.strength, stage: plan.stage, mode: o.mode || 'guided', status: 'running', light: !!o.light, readiness: o.readiness || null, startedAt: at, pausedMs: 0, ex: plan.ex, cur: { i: 0, phase: 'ready', exStart: at } }; });
  return id;
}

/** The workout itself. */
export function openRunner(id) {
  let timer = null, alerted = null, asking = '';
  const el = openSheet({ title: state().sessions[id]?.name || 'Workout', wide: true, body: '<div id="ss" aria-live="polite"></div>', close: () => clearInterval(timer) });
  const box = el.querySelector('#ss'), X = () => state().sessions[id];
  const tick = () => { const x = X(); if (!x || !box.isConnected) { clearInterval(timer); return; }
    box.querySelectorAll('[data-t]').forEach(n => { const c = x.cur || {}, r = ref(x), k = n.dataset.t;
      n.textContent = k === 'total' ? clock(totalMs(x)) : k === 'ex' ? clock(r - (c.exStart || r)) : k === 'set' ? clock(r - (c.setStart || r)) : clock(Math.max(0, (c.restEnd || r) - r)); });
    const c = x.cur || {}; if (c.phase === 'rest' && c.restEnd && ref(x) >= c.restEnd && alerted !== c.restEnd && x.status === 'running') { alerted = c.restEnd; alertEnd(training(state())); draw(); } };
  timer = setInterval(tick, 500);
  const back = () => { if (document.visibilityState === 'visible' && box.isConnected) draw(); else if (!box.isConnected) document.removeEventListener('visibilitychange', back); };
  document.addEventListener('visibilitychange', back);
  const go = fn => { put(id, fn); draw(); };
  function move(x, to) { const at = now(); x.cur = { i: to, phase: to >= x.ex.length ? 'finish' : 'ready', exStart: at }; }
  function draw() {
    const x = X(); if (!x) { box.innerHTML = '<p class="sm">This workout is no longer here.</p>'; return; }
    if (['done', 'partial', 'stopped'].includes(x.status)) { box.innerHTML = savedView(x); box.querySelector('[data-close-s]')?.addEventListener('click', () => closeSheet()); return; }
    const c = x.cur || { i: 0, phase: 'ready' }, paused = x.status === 'paused', t = training(state());
    let h = `<div class="ss-top"><div><div class="xs mute">Total</div><b class="num big" data-t="total">${clock(totalMs(x))}</b></div><div class="row" style="gap:6px">
      <button class="btn sm" data-s="${paused ? 'resume' : 'pause'}">${icon(paused ? 'play' : 'pause')} ${paused ? 'Resume' : 'Pause'}</button><button class="btn ghost sm" data-s="ask-stop">${icon('stop')} Stop</button></div></div>
      ${seg('Mode', [['guided', 'Guided'], ['manual', 'Manual']], x.mode)}
      <nav class="ss-steps" aria-label="Exercises">${x.ex.map((e, i) => `<button class="ss-step ${i === c.i && x.mode === 'guided' ? 'on' : ''} st-${exStatus(e) || 'open'}" data-s="jump" data-i="${i}" aria-label="${esc(EX[e.id].name)}, ${exStatus(e) || 'not started'}">${i + 1}</button>`).join('')}</nav>`;
    if (paused) h += banner('pause', 'Paused', 'All timers are stopped. Resume when you\u2019re ready.', '', 'info');
    if (asking === 'stop') h += `<section class="card flat" id="ss-ask"><h3>Stop and save this workout?</h3><p class="sm">What you did is kept${setsDone(x) ? ` (${plural(setsDone(x), 'set')})` : ''}. Nothing is taken away and your plan just carries on.</p><div class="row" style="gap:6px;margin-top:10px"><button class="btn pri sm" data-s="stop">Stop and save</button><button class="btn ghost sm" data-s="no-stop">Keep going</button></div></section>`;
    if (asking === 'unwell') h += unwellView();
    h += x.mode === 'manual' ? manualView(x, t) : c.phase === 'finish' ? finishView(x) : guidedView(x, c, t);
    h += `<button class="btn text sm" data-s="unwell" style="margin-top:12px;color:var(--danger)">${icon('alert')} I feel unwell</button>`;
    box.innerHTML = h; bind(x); tick();
  }
  function guidedView(x, c, t) {
    const e = x.ex[c.i], ex = EX[e.id], n = (e.sets || []).length, lad = SLOTS[e.slot].ladder, easier = lad.slice(0, lad.indexOf(e.id)).reverse();
    let h = `<section class="ss-ex"><div class="row between"><div><div class="xs mute">Exercise ${c.i + 1} of ${x.ex.length} · ${esc(SLOTS[e.slot].name)}</div><h3 style="margin:2px 0">${esc(ex.name)}</h3><div class="sm">Set ${Math.min(n + 1, e.planned)} of ${e.planned} · ${esc(target(e))}${e.kind === 'mins' ? '' : ` · leave ${STAGES[x.stage ?? 0].rir} in the tank`}</div>${e.subFor ? `<div class="xs mute">Easier option for ${esc(EX[e.subFor].name)}</div>` : ''}</div><div class="xs mute" style="text-align:end">This exercise<br><b class="num" data-t="ex">0:00</b></div></div>
      ${figure(e.id, ex.name, e.kind)}<details><summary class="sm">How to do it</summary><p class="sm">${esc(ex.how)}</p><ul class="xs">${ex.cues.map(q => `<li>${esc(q)}</li>`).join('')}</ul>${STAGES[x.stage ?? 0].tempo && e.kind === 'reps' ? `<p class="xs"><b>Tempo:</b> ${esc(STAGES[x.stage].tempo)}</p>` : ''}</details>
      ${prevLine(e, x)}${n ? `<div class="sets-done">${e.sets.map((s, j) => `<span class="chip ok">Set ${j + 1}: ${s.v}${unit(e)}</span>`).join('')}</div>` : ''}`;
    if (c.phase === 'ready' || c.phase === 'rest') {
      if (c.phase === 'rest') { const left = (c.restEnd || 0) - ref(x); h += `<div class="ss-rest ${left <= 0 ? 'over' : ''}" role="timer"><div class="xs">${left > 0 ? 'Rest' : 'Rest is over'}</div><b class="num huge" data-t="rest">${clock(Math.max(0, left))}</b>${left <= 0 ? '<p class="sm">Start the next set when you\u2019re ready.</p>' : ''}<div class="row" style="gap:6px;justify-content:center"><button class="btn sm" data-s="rest-" aria-label="15 seconds less rest">\u221215 s</button><button class="btn sm" data-s="rest+" aria-label="15 seconds more rest">+15 s</button></div></div>`; }
      if (n < e.planned) h += `<button class="btn pri block big-btn" data-s="start-set" ${x.status === 'paused' ? 'disabled' : ''}>${icon('play')} ${e.kind === 'hold' ? `Start hold ${n + 1}` : e.kind === 'mins' ? 'Start' : `Start set ${n + 1}`}</button>`;
      h += `<div class="row" style="gap:6px;margin-top:8px">${easier.length && !n ? `<button class="btn sm" data-s="sub" data-to="${easier[0]}">Easier: ${esc(EX[easier[0]].name)}</button>` : ''}${n < e.planned ? `<button class="btn ghost sm" data-s="skip">Skip exercise</button>` : ''}</div>`;
    }
    if (c.phase === 'set') h += `<div class="ss-rest" role="timer"><div class="xs">${e.kind === 'hold' ? 'Holding' : 'Set'}</div><b class="num huge" data-t="set">0:00</b></div><button class="btn pri block big-btn" data-s="end-set" ${x.status === 'paused' ? 'disabled' : ''}>${icon('check')} ${e.kind === 'hold' ? 'End hold' : 'Done'}</button>`;
    if (c.phase === 'log') { const v0 = e.kind === 'hold' ? Math.round((c.setEnd - c.setStart) / 1000) : e.kind === 'mins' ? Math.max(1, Math.round((c.setEnd - c.setStart) / 60000)) : (e.sets.at(-1)?.v ?? e.lo);
      h += `<form data-f="log" class="col" style="margin-top:8px"><label class="field"><span>${e.kind === 'hold' ? 'Seconds held' : e.kind === 'mins' ? 'Minutes' : `Reps${e.side ? ' each side' : ''}`}</span><div class="stepper"><button type="button" class="btn" data-step="-1" aria-label="One less">\u2212</button><input class="input num" name="v" inputmode="numeric" value="${v0}" aria-label="Amount done"><button type="button" class="btn" data-step="1" aria-label="One more">+</button></div></label><button class="btn pri block">Save set</button></form>`; }
    if (c.phase === 'exdone') h += `<div class="field" style="margin-top:10px"><span>How did your technique feel?</span>${seg('Technique', [['good', 'Good'], ['unsure', 'Not sure'], ['poor', 'Poor']], e.tech || '')}</div><button class="btn pri block" data-s="next" style="margin-top:10px">${c.i + 1 < x.ex.length ? `Next: ${esc(EX[x.ex[c.i + 1].id].name)}` : 'Finish'}</button>`;
    return h + '</section>';
  }
  function manualView(x, t) {
    const c = x.cur || {}, r = c.phase === 'rest' ? (c.restEnd || 0) - ref(x) : null;
    return `<div class="ss-rest sm" style="margin:10px 0">${r != null ? `<div class="xs">${r > 0 ? 'Rest' : 'Rest is over'}</div><b class="num" data-t="rest">${clock(Math.max(0, r))}</b>` : '<div class="xs">Rest timer</div>'}<div class="row" style="gap:6px;justify-content:center;margin-top:6px"><button class="btn sm" data-s="m-rest">${icon('timer')} Rest ${STAGES[x.stage ?? 0].rest} s</button>${r != null ? '<button class="btn ghost sm" data-s="m-rest-off">Clear</button>' : ''}</div></div>
      <div class="list">${x.ex.map((e, i) => { const ex = EX[e.id], lad = SLOTS[e.slot].ladder, easier = lad.slice(0, lad.indexOf(e.id)).reverse()[0];
        return `<div class="item" style="display:block"><div class="row between nowrap"><div><b>${esc(ex.name)}</b><div class="xs mute">${e.planned} × ${esc(target(e))}${e.subFor ? ` · easier option for ${esc(EX[e.subFor].name)}` : ''}</div>${prevLine(e, x)}</div><span class="chip ${exStatus(e) === 'skipped' ? '' : exStatus(e) ? 'ok' : ''}">${esc({ completed: 'Done', partial: 'Partly', skipped: 'Skipped', substituted: 'Easier option', '': 'Not started' }[exStatus(e)])}</span></div>
        <div class="row" style="gap:6px;margin-top:6px">${Array.from({ length: e.planned }, (_, j) => `<input class="input num sm-in" data-m="${i}" data-j="${j}" inputmode="numeric" value="${e.sets[j]?.v ?? ''}" placeholder="${unit(e) || 'reps'}" aria-label="${esc(ex.name)}, set ${j + 1}" ${e.status === 'skipped' ? 'disabled' : ''}>`).join('')}</div>
        <div class="row" style="gap:6px;margin-top:6px">${e.status === 'skipped' ? `<button class="btn ghost sm" data-s="unskip" data-i="${i}">Undo skip</button>` : `${!e.sets.length ? `<button class="btn ghost sm" data-s="skip" data-i="${i}">Skip</button>` : ''}${easier && !e.sets.length ? `<button class="btn ghost sm" data-s="sub" data-i="${i}" data-to="${easier}">Easier</button>` : ''}`}${e.sets.length ? seg(`Technique, ${ex.name}`, [['good', 'Good'], ['unsure', 'Not sure'], ['poor', 'Poor']], e.tech || '').replace('class="seg"', `class="seg" data-tech="${i}"`) : ''}</div></div>`; }).join('')}</div>
      <button class="btn pri block" data-s="to-finish" style="margin-top:12px">Finish</button>${c.phase === 'finish' ? finishView(x) : ''}`;
  }
  function prevLine(e, x) { const p = lastPerf(state(), e.id, e.slot); if (!p) return '<p class="xs mute prev">First time on this one.</p>';
    return `<p class="xs mute prev">Last time (${esc(shortDate(p.date))}${p.id !== e.id ? `, ${esc(EX[p.id].name)}` : ''}): ${p.sets.join(', ')}${p.kind === 'hold' ? ' s' : p.kind === 'mins' ? ' min' : ''}. A guide, not a target.</p>`; }
  function finishView(x) {
    const f = x.feel || {};
    return `<section class="ss-ex" id="ss-fin"><h3>How was it?</h3><p class="sm mute">${plural(setsDone(x), 'set')} of ${setsPlanned(x)} planned.</p>
      <div class="field" style="margin-top:8px"><span>Effort, 1 is very easy and 10 is all-out</span><div class="row" style="gap:4px" role="group" aria-label="Effort">${Array.from({ length: 10 }, (_, i) => `<button class="btn sm ${f.effort === i + 1 ? 'pri' : ''}" data-s="effort" data-v="${i + 1}" aria-pressed="${f.effort === i + 1}">${i + 1}</button>`).join('')}</div></div>
      <div class="field" style="margin-top:10px"><span>Any pain? Not effort or muscle burn, but pain in a joint or elsewhere</span>${seg('Pain', [['no', 'No'], ['yes', 'Yes']], f.pain == null ? '' : f.pain ? 'yes' : 'no')}</div>
      ${f.pain ? '<p class="note">Thanks for noting it. Next time the easier version is suggested for that movement. If the pain stays or comes back, stop that exercise and ask a doctor or physiotherapist.</p>' : ''}
      <label class="field" style="margin-top:10px"><span>Note (optional)</span><input class="input" id="ss-note" maxlength="200" value="${esc(f.note || '')}"></label>
      <button class="btn pri block" data-s="save" style="margin-top:12px">Save workout</button></section>`;
  }
  function unwellView() {
    return `<section class="card flat" id="ss-unwell" style="border-color:var(--danger)"><h3>Stop if you notice any of these</h3><ul class="sm">${SYMPTOMS.slice(0, 5).map(s => `<li>${esc(s)}</li>`).join('')}</ul><p class="sm"><b>${esc(STOP_TEXT)}</b></p><p class="xs mute">Stopping saves what you did, and pauses the program until you record a doctor\u2019s clearance again.</p><div class="row" style="gap:6px;margin-top:10px"><button class="btn pri sm" data-s="stop-unwell">Stop the workout</button><button class="btn ghost sm" data-s="no-stop">I\u2019m fine, go back</button></div></section>`;
  }
  function savedView(x) {
    const mins = Math.round(((x.endedAt || now()) - x.startedAt - (x.pausedMs || 0)) / 60000);
    return `<div class="empty" style="padding-top:8px"><div class="ic" style="color:var(--body-ink)">${icon('check')}</div><h4>${x.status === 'done' ? 'Workout saved' : 'Saved what you did'}</h4><p class="sm">${plural(setsDone(x), 'set')} of ${setsPlanned(x)} in ${plural(Math.max(0, mins), 'minute')}.${x.xp ? ` +${x.xp} Body.` : ''}${x.steadyXp ? ` +${x.steadyXp} for a steady week.` : ''}${x.safeXp ? ` +${x.safeXp} for stopping when you felt unwell.` : ''}${x.status !== 'done' ? ' Nothing is taken away.' : ''}</p></div><div class="list">${x.ex.map(e => `<div class="kv"><span>${esc(EX[e.id].name)}</span><b>${esc({ completed: 'Done', partial: 'Partly done', skipped: 'Skipped', substituted: 'Easier option', '': 'Not done' }[exStatus(e)])}${e.sets.length ? ` · ${e.sets.map(s => s.v).join(', ')}${unit(e)}` : ''}</b></div>`).join('')}</div><button class="btn block" data-close-s style="margin-top:12px">Close</button>`;
  }
  function end(x, st, how) {
    if (!['running', 'paused'].includes(x.status)) return;
    const done = setsDone(x), T = x.date; x.endedAt = now(); if (x.status === 'paused') { x.pausedMs = (x.pausedMs || 0) + (now() - x.pauseAt); }
    x.status = how === 'save' ? (x.ex.every(e => e.status === 'skipped' || e.sets.length >= e.planned) && done ? 'done' : done ? 'partial' : 'stopped') : done ? 'partial' : 'stopped';
    x.xp = x.status === 'done' ? 30 : x.status === 'partial' ? 15 : 0; if (x.xp) xpAdd(st.days[T] ||= newDay(T), 'body', x.xp);
    // A steady week: the second strength session in a week (Saturday to Friday) adds 20, once a week.
    const bonus = steadyBonus(st, x); if (bonus) { xpAdd(st.days[T], 'body', bonus); x.steadyXp = bonus; }
    if (done && x.key !== 'X') { const t = training(st); st.training = { ...t, seq: t.seq + 1, moved: null }; }
    x.ex.forEach(e => { e.status = exStatus(e); });
  }
  function bind(x) {
    box.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { const n = g.getAttribute('aria-label'), v = b.dataset.v;
      if (n === 'Mode') go(y => { y.mode = v; if (v === 'guided' && y.cur.phase === 'finish') y.cur.phase = 'ready'; });
      else if (n === 'Pain') go(y => { y.feel = { ...(y.feel || {}), pain: v === 'yes' }; });
      else if (n === 'Technique') go(y => { y.ex[y.cur.i].tech = v; });
      else if (g.dataset.tech != null) go(y => { y.ex[+g.dataset.tech].tech = v; }); }));
    box.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const i = box.querySelector('[name=v]'); i.value = Math.max(0, (+i.value || 0) + +b.dataset.step); });
    box.querySelector('[data-f=log]')?.addEventListener('submit', e => { e.preventDefault(); const v = Math.max(0, Math.min(999, Math.round(+e.target.v.value || 0)));
      go(y => { const c = y.cur, ex = y.ex[c.i]; ex.sets.push({ v, at: now() }); ex.status = exStatus(ex); if (ex.sets.length < ex.planned && ex.rest) { c.phase = 'rest'; c.restLen = ex.rest; c.restEnd = now() + ex.rest * 1000; } else c.phase = ex.sets.length >= ex.planned ? 'exdone' : 'ready'; c.setStart = null; }); });
    box.querySelectorAll('[data-m]').forEach(inp => inp.onchange = () => { const i = +inp.dataset.m, j = +inp.dataset.j, raw = inp.value.trim();
      go(y => { const e = y.ex[i], vals = Array.from({ length: e.planned }, (_, k) => k === j ? raw : (e.sets[k]?.v ?? '')); e.sets = vals.filter(v => v !== '' && v != null && !Number.isNaN(+v)).map(v => ({ v: Math.max(0, Math.round(+v)), at: now() })); e.status = exStatus(e); }); });
    box.querySelector('#ss-note')?.addEventListener('change', e => put(id, y => { y.feel = { ...(y.feel || {}), note: e.target.value.trim() }; }));
    box.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const a = b.dataset.s, i = b.dataset.i != null ? +b.dataset.i : null;
      if (a === 'pause') return go(y => { y.status = 'paused'; y.pauseAt = now(); });
      if (a === 'resume') return go(y => { const d = now() - y.pauseAt; y.pausedMs = (y.pausedMs || 0) + d; ['exStart', 'setStart', 'restEnd'].forEach(k => { if (y.cur[k]) y.cur[k] += d; }); y.status = 'running'; y.pauseAt = null; });
      if (a === 'ask-stop') { asking = 'stop'; return draw(); } if (a === 'no-stop') { asking = ''; return draw(); } if (a === 'unwell') { asking = 'unwell'; return draw(); }
      if (a === 'stop') { asking = ''; put(id, (y, st) => end(y, st, 'stop')); toast('Saved what you did'); return draw(); }
      if (a === 'stop-unwell') { asking = ''; put(id, (y, st) => { const was = y.status; end(y, st, 'stop'); if (['running', 'paused'].includes(was)) { y.unwell = true; pauseForSign(st, today(), 'You stopped a workout because you felt unwell.'); y.safeXp = safeXP(st, today()); } }); return draw(); }
      if (a === 'jump') return go(y => { if (y.mode === 'guided') move(y, i); });
      if (a === 'start-set') return go(y => { y.cur.phase = 'set'; y.cur.setStart = now(); y.cur.restEnd = null; });
      if (a === 'end-set') return go(y => { y.cur.phase = 'log'; y.cur.setEnd = now(); });
      if (a === 'rest-' || a === 'rest+') return go(y => { y.cur.restEnd = Math.max(now(), (y.cur.restEnd || now()) + (a === 'rest+' ? 15000 : -15000)); });
      if (a === 'm-rest') return go(y => { y.cur.phase = 'rest'; y.cur.restEnd = now() + STAGES[y.stage ?? 0].rest * 1000; });
      if (a === 'm-rest-off') return go(y => { y.cur.phase = 'ready'; y.cur.restEnd = null; });
      if (a === 'skip') return go(y => { const k = i ?? y.cur.i; y.ex[k].status = 'skipped'; if (y.mode === 'guided') move(y, k + 1); });
      if (a === 'unskip') return go(y => { y.ex[i].status = ''; });
      if (a === 'sub') return go(y => { const e = y.ex[i ?? y.cur.i]; e.subFor ||= e.id; e.id = b.dataset.to; if (e.subFor === e.id) e.subFor = null; });
      if (a === 'next') return go(y => move(y, y.cur.i + 1));
      if (a === 'to-finish') return go(y => { y.cur.phase = 'finish'; });
      if (a === 'effort') return go(y => { y.feel = { ...(y.feel || {}), effort: +b.dataset.v }; });
      if (a === 'save') { put(id, (y, st) => end(y, st, 'save')); toast(X().xp ? `+${X().xp} Body` : 'Saved'); return draw(); }
    });
  }
  draw(); return el;
}

/** A short record of any activity, for days without the program (and before clearance). */
export function openLog() {
  const T = today();
  openSheet({ title: 'Log an activity', body: `<form id="lg" class="col" novalidate><label class="field"><span>What did you do?</span><input class="input" name="what" maxlength="80" placeholder="A walk, football, stretching" autofocus></label><label class="field"><span>Minutes</span><input class="input" name="mins" inputmode="numeric" placeholder="30"></label><label class="field"><span>Day</span><input class="input" type="date" name="date" value="${T}" max="${T}"></label><small class="err" hidden></small></form><p class="note">This is a record only. It doesn\u2019t start or change a training program.</p>`, foot: '<button class="btn pri block" form="lg">Save</button>',
    init: el => { el.querySelector('#lg').onsubmit = e => { e.preventDefault(); const f = e.target, err = f.querySelector('.err'), what = f.what.value.trim(), m = +f.mins.value, date = f.date.value || T;
      if (!what) { err.textContent = 'Say what you did.'; err.hidden = false; return; } if (!(m >= 1 && m <= 600)) { err.textContent = 'Minutes has to be between 1 and 600.'; err.hidden = false; return; } if (date > T) { err.textContent = 'That day hasn\u2019t come yet.'; err.hidden = false; return; }
      update(st => { (st.sessions ||= {})['l' + uid()] = { date, key: 'log', name: what, status: 'done', mins: Math.round(m), startedAt: now(), endedAt: now() + Math.round(m) * 60000, pausedMs: 0, ex: [] }; });
      closeSheet(true); toast('Saved'); }; } });
}

/** Recording medical clearance turns the program on. Only you can record it; the app never assumes it. */
export function openClearance() {
  const T = today(), t = training(state());
  openSheet({ title: 'Record medical clearance', body: `<form id="cl" class="col" novalidate><p class="sm">Record this only after a doctor has said this kind of training is fine for you.</p>
    <label class="row nowrap sm" style="margin-top:6px"><input type="checkbox" name="ok"><span>A doctor has cleared me for home strength training</span></label>
    <label class="field"><span>Date of the check</span><input class="input" type="date" name="date" value="${esc(t.cleared?.date || T)}" max="${T}"></label>
    <label class="field"><span>Doctor or clinic (optional)</span><input class="input" name="by" maxlength="80" value="${esc(t.cleared?.by || '')}"></label>
    <label class="field"><span>Limits the doctor gave (optional)</span><input class="input" name="limits" maxlength="200" value="${esc(t.cleared?.limits || '')}" placeholder="For example: no max tests for 4 weeks"></label><small class="err" hidden></small></form>
    <p class="note">The program starts at Foundation with the easiest versions. You can turn it off again at any time.</p>`, foot: '<button class="btn pri block" form="cl">Turn the program on</button>',
    init: el => { el.querySelector('#cl').onsubmit = e => { e.preventDefault(); const f = e.target, err = f.querySelector('.err');
      if (!f.ok.checked) { err.textContent = 'Tick the box once a doctor has cleared you.'; err.hidden = false; return; } if (!f.date.value || f.date.value > T) { err.textContent = 'Pick the day of the check. It can\u2019t be in the future.'; err.hidden = false; return; }
      update(st => { const t0 = training(st); st.training = { ...t0, cleared: { date: f.date.value, by: f.by.value.trim(), limits: f.limits.value.trim(), at: now() }, paused: null, stageFrom: t0.stageFrom || T }; });
      closeSheet(true); toast('Program on. It starts at Foundation'); }; } });
}
