// Body: the adaptive training program (off until medical clearance is recorded), with its calendar, exercise library,
// recovery center, food and energy journal and progress. The daily watch entry (sleep, steps, resting heart rate) stays as it was.
import { isLive, state, update } from '../core/store.js';
import { today, addDays, lastN, shortDate, niceDate, DOW3, diffDays } from '../core/time.js';
import { fmt, plural, avg } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, stat, tile, banner } from '../ui/components.js';
import { bars, line } from '../ui/charts.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { EX, SLOTS, STAGES, SESSIONS, SYMPTOMS, SEQUENCE, TEMPLATE_SLOTS, training, programOn, planSession, planTemplate, checkTemplate, upcoming, fits, stageChecks, slotAdvice, running, doneSessions, isStrength, movementSummary, previewMove, withSchedule } from '../calc/training.js';
import { openReadiness, openRunner, openLog, openClearance, clock, totalMs, target, STOP_TEXT } from '../flows/session.js';
import { sleepStats } from '../calc/stats.js';
import { day, putDay, xpAdd, isLong } from './shared.js';
import * as more from './body-more.js';
export const title = 'Body';
export const when = x => x === today() ? 'Today' : x === addDays(today(), 1) ? 'Tomorrow' : niceDate(x);
const exLine = e => `${e.planned} \u00d7 ${target(e)}`;
const VIEWS = [['', 'Program'], ['calendar', 'Calendar'], ['library', 'Exercises'], ['recovery', 'Recovery'], ['journal', 'Food and energy'], ['progress', 'Progress']];

function tabs(cur) { return `<nav class="tabs" aria-label="Body views" data-tabs>${VIEWS.filter(([k])=>!isLive() || !['calendar','library'].includes(k)).map(([k, l]) => `<a href="#/body${k ? '/' + k : ''}" ${k === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`; }
function runningBanner(S) { const x = running(S); if (!x) return '';
  return banner('timer', x.status === 'paused' ? `${x.name} is paused` : `${x.name} is in progress`, `Started ${x.date === today() ? 'today' : shortDate(x.date)}, ${clock(totalMs(x))} so far. Everything you did is saved.`, `<button class="btn pri sm" data-act="resume" data-id="${esc(x.id)}">Open it</button>`, 'info'); }
export function gateCard(S) {
  if (isLive()) return card('Activity and recovery', '<p class="sm">Log activity you have already done, and review your sleep and recovery. A personal training plan should be agreed with a qualified health professional, especially after feeling dizzy or unwell during exercise.</p><button class="btn pri block" data-act="log" style="margin-top:12px">Log an activity</button>'+stopCard(), { icon: 'body', area: 'body' });
  const t = training(S);
  if (t.paused) return card('Training program paused', `<p class="sm">${esc(t.paused.why)} (${esc(shortDate(t.paused.on))}). Please check with a doctor before you train again, then record the clearance here.</p><div class="row" style="gap:6px;margin-top:10px"><button class="btn pri" data-act="clearance">Record medical clearance</button><button class="btn" data-act="log">Log an activity</button></div>${stopCard()}`, { icon: 'alert', area: 'body' });
  return card('Training program is off', `<p class="sm">The personal training program stays off until you record that a doctor has cleared you for it. Once you have, the program starts at Foundation, on the easiest versions.</p>
    <div class="row" style="gap:6px;margin-top:10px"><button class="btn pri" data-act="clearance">Record medical clearance</button><button class="btn" data-act="log">Log an activity</button></div>
    <p class="note">Until then you can log what you do, read through the exercises, and keep entering sleep and steps.</p>${stopCard()}`, { icon: 'lock', area: 'body' });
}
const stopCard = () => `<details style="margin-top:12px"><summary class="sm"><b>Warning signs: when to stop</b></summary><ul class="sm">${SYMPTOMS.slice(0, 5).map(s => `<li>${esc(s)}</li>`).join('')}</ul><p class="sm">${esc(STOP_TEXT)}</p></details>`;
function nextCard(S, T) {
  const t = training(S), up = upcoming(S, T, 4, isLong), nx = up[0]; if (!nx) return card('Next session', '<p class="sm">No day fits in the next weeks. Check your training days in Program settings, or the days you marked unavailable in Calendar.</p>', { icon: 'body', area: 'body' });
  const plan = planSession(S, nx.key), tod = nx.date === T, st = STAGES[t.stage];
  return `<section class="card"><div class="card-head"><span class="chip body" style="padding:6px">${icon('body').replace('<svg class=""', '<svg style="width:16px;height:16px"')}</span><h3>${esc(plan.name)} \u00b7 ${esc(when(nx.date))}</h3><span class="sub">${esc(st.name)}</span></div>
    <p class="sm mute" style="margin-top:-6px">${esc(plan.focus)}${nx.long ? '. A long day: a lighter version is offered before you start.' : ''}${t.cleared?.limits ? `. Doctor\u2019s note: ${esc(t.cleared.limits)}` : ''}</p>
    <div class="list" style="margin-top:8px">${plan.ex.map(e => `<div class="item"><div class="grow"><div class="t">${esc(EX[e.id].name)}</div><div class="meta">${esc(SLOTS[e.slot].name)} \u00b7 ${esc(exLine(e))}${e.rest ? ` \u00b7 rest ${e.rest} s` : ''}</div></div></div>`).join('')}</div>
    <div class="row" style="gap:6px;margin-top:12px">${running(S) ? '' : tod ? `<button class="btn pri grow" data-act="start" data-key="${nx.key}">${icon('play')} Start</button>` : `<button class="btn grow" data-act="start" data-key="${nx.key}">${icon('play')} Start it now</button>`}<button class="btn ghost" data-act="move">Move</button></div>
    ${up.length > 1 ? `<h4 style="margin:14px 0 4px">After that</h4><div class="list">${up.slice(1).map(u => `<div class="kv"><span>${esc(SESSIONS[u.key].name)}</span><b>${esc(when(u.date))}</b></div>`).join('')}</div>` : ''}
    <p class="note">Sessions go in order (${SEQUENCE(t.stage).map(k => SESSIONS[k].name.replace('Session ', '')).join(', ')}), on your training days. A missed one simply stays next: nothing is doubled up.</p></section>`;
}
function stageCard(S, T) {
  const t = training(S), c = stageChecks(S, T), adv = Object.keys(SLOTS).map(k => [k, slotAdvice(S, k)]).filter(([, a]) => a);
  return card(`Stage ${t.stage + 1} of 6: ${c.stage.name}`, `<p class="sm" style="margin-top:-6px">${esc(c.stage.aim)} ${esc(c.stage.sets)} sets, ${esc(c.stage.reps.join(' to '))} reps or ${esc(c.stage.hold.join(' to '))} second holds, leaving ${esc(c.stage.rir)} reps in the tank.</p>
    <div class="row" style="gap:4px;margin:10px 0" aria-hidden="true">${STAGES.map((s, i) => `<span class="stage-dot ${i < t.stage ? 'done' : i === t.stage ? 'on' : ''}" title="${esc(s.name)}"></span>`).join('')}</div>
    <h4 style="margin:6px 0 4px">Ready to move on when</h4><div class="list">${c.checks.map(k => `<div class="kv"><span>${k.ok ? '\u2713' : '\u25cb'} ${esc(k.label)}</span><b>${esc(k.have)}</b></div>`).join('')}</div>
    ${c.next ? `<button class="btn ${c.ready ? 'pri' : ''} block" data-act="stage-next" ${c.ready ? '' : 'disabled'} style="margin-top:10px">${c.ready ? `Move to ${esc(c.next.name)}` : `${esc(c.next.name)} opens when the checks are met`}</button>` : '<p class="note">This is the last stage. After the review you can start a new cycle.</p>'}
    ${t.stage > 0 ? '<button class="btn text sm" data-act="stage-back">Go back a stage</button>' : ''}
    <p class="note">Usually ${esc(c.stage.about)}, but there is no deadline. You move on only when you\u2019re ready, and only when you press the button. Easy days count separately, under Walking and mobility.${t.cleared?.limits ? ' Follow your doctor\u2019s note before moving on.' : ''}</p>
    ${adv.length ? `<h4 style="margin:14px 0 4px">Suggested changes</h4>${adv.map(([k, a]) => `<div class="item"><div class="grow"><div class="t">${a.dir > 0 ? 'Ready for a harder version' : 'Try an easier version'}: ${esc(EX[a.to].name)}</div><div class="meta">${esc(SLOTS[k].name)} \u00b7 ${esc(a.why)}</div></div><button class="btn sm" data-act="level" data-slot="${k}" data-to="${esc(a.to)}">Use it</button></div>`).join('')}<p class="xs mute">Nothing changes until you tap Use it.</p>` : ''}`, { icon: 'flag', area: 'body', action: '<button class="btn ghost sm" data-act="settings">Program settings</button>' });
}
function templatesCard(S) {
  const list = Object.entries(S.templates || {}).sort((a, b) => (a[1].created || 0) - (b[1].created || 0));
  return card('Your templates', `<p class="sm mute" style="margin-top:-6px">Your own mix of the program\u2019s movements, always on the version you\u2019re on now and within the stage\u2019s sets. It counts for recovery, so it never lands too close to a strength session.</p>
    ${list.length ? `<div class="list" style="margin-top:8px">${list.map(([id, x]) => `<div class="item"><div class="grow"><div class="t">${esc(x.name)}</div><div class="meta">${esc(x.slots.map(s => SLOTS[s.slot].name).join(', '))}</div></div><button class="btn sm" data-act="tpl-start" data-id="${esc(id)}">${icon('play')} Start</button><button class="btn ghost sm" data-act="tpl-edit" data-id="${esc(id)}" aria-label="Change ${esc(x.name)}">Change</button></div>`).join('')}</div>` : ''}
    <button class="btn block" data-act="tpl-edit" style="margin-top:10px">${icon('plus')} New template</button>`, { icon: 'layers', area: 'body' });
}
function movementCard(S, T) {
  const m = movementSummary(S, T, 28);
  return card('Walking and mobility', `<p class="sm mute" style="margin-top:-6px">Easy days, walks and stretching, counted on their own. They help recovery and fitness and never change your strength stage.</p>
    <div class="stats s3" style="margin-top:10px">${stat('Walking', `${fmt(m.walk)} min`, 'last 4 weeks')}${stat('Mobility', `${fmt(m.mobility)} min`, 'last 4 weeks')}${stat('Other activity', `${fmt(m.log)} min`, 'you logged')}</div>
    <button class="btn block" data-act="log" style="margin-top:10px">${icon('plus')} Log an activity</button>`, { icon: 'steps', area: 'body' });
}
function recoveryAsk(S, T) {
  const x = doneSessions(S).filter(isStrength).at(-1);
  if (!x || x.recovery || x.date >= T || diffDays(x.date, T) > 3) return '';
  return banner('heart', `How do you feel after ${x.name.toLowerCase()} on ${shortDate(x.date)}?`, 'This helps plan how hard the next session should be.', `<button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="fresh">Fresh</button><button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="sore">A bit sore</button><button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="very">Very sore</button>`);
}
export function watchCard(S, T) {
  const y = addDays(T, -1), d = day(T), yd = day(y), ss = sleepStats(S.days, S.settings.longDays || [], T);
  return card('Watch entry', `<p class="mute sm" style="margin-top:-6px">From your watch app, once a morning: last night's sleep, yesterday's steps and your resting heart rate.</p><div class="tiles t3" style="margin-top:10px">${tile('Sleep', d.sleep != null ? `${d.sleep} h` : '–', 'last night', { open: 'sleep', icon: 'moon', color: 'var(--mind)' })}${tile('Steps', yd.steps ? fmt(yd.steps) : '–', 'yesterday', { open: 'steps', icon: 'steps', color: 'var(--blue)' })}${tile('Resting HR', d.rhr ?? yd.rhr ?? '–', 'beats a minute', { open: 'rhr', icon: 'heart', color: 'var(--danger)' })}</div><button class="btn block" data-act="watch" style="margin-top:12px">${icon('plus')} Enter today's numbers</button>${ss.week != null ? `<p class="note">Sleep this week: ${ss.week.toFixed(1)} h a night. Before ${esc((S.settings.longLabel || 'long day').toLowerCase())}s: ${ss.beforeLong?.toFixed(1) ?? '–'} h.</p>` : ''}`, { icon: 'moon', area: 'mind' });
}
function programView(S, T) {
  const on = !isLive() && programOn(S);
  return `<div class="banners">${runningBanner(S)}${on ? recoveryAsk(S, T) : ''}</div><div class="grid"><div>${on ? nextCard(S, T) + stageCard(S, T) + templatesCard(S) : gateCard(S)}</div><div>${movementCard(S, T)}${watchCard(S, T)}</div></div>`;
}
export function render(S, r) {
  const T = today(), on = !isLive() && programOn(S), v = VIEWS.some(([k]) => k && k === r.rest[0] && (!isLive() || !['calendar','library'].includes(k))) ? r.rest[0] : '';
  const body = v === '' ? programView(S, T) : `<div class="banners">${runningBanner(S)}</div>` + more.views[v](S, T);
  return pageHead('Body', `${on ? STAGES[training(S).stage].name + ' stage' : 'Training program off'} \u00b7 ${niceDate(T)}`) + tabs(v) + body;
}
export function bind(root, r) {
  more.bind(root, r);
  const tb = root.querySelector('[data-tabs]'); if (tb) tb.onkeydown = e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const a = [...tb.querySelectorAll('a')], i = a.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); a[(i + (e.key === 'ArrowRight' ? 1 : a.length - 1)) % a.length].focus(); };
  if (r.rest[0] && open[r.rest[0]]) { const k = r.rest[0]; history.replaceState(null, '', '#/body'); setTimeout(() => open[k](), 0); }
}
/** Starting checks the program is on, no session is running, and that today keeps the recovery time. */
function canStart(S, key, o = {}) {
  if (isLive() || !programOn(S)) { toast('The training program is off until medical clearance is recorded'); return false; }
  const x = running(S); if (x) { openRunner(x.id); return false; }
  const f = fits(S, key, today(), { T: today(), strength: o.strength, ignoreDay: true });
  if (!f.ok) { toast(f.why); return false; }
  return true;
}
export const actions = {
  start: el => { const S = state(); if (canStart(S, el.dataset.key)) openReadiness(el.dataset.key); },
  resume: el => openRunner(el.dataset.id),
  clearance: () => isLive() ? toast('Use an activity plan agreed with a qualified health professional.') : openClearance(), log: () => openLog(), watch: () => watchForm(), settings: () => settingsSheet(),
  move: () => moveSheet(),
  'stage-next': () => { const S = state(), c = stageChecks(S, today()); if (!c.ready || !c.next) return; update(st => { const t = training(st); st.training = { ...t, stage: t.stage + 1, stageFrom: today(), seq: 0, moved: null }; }); toast(`Stage ${training(state()).stage + 1}: ${STAGES[training(state()).stage].name}`); },
  'stage-back': () => update(st => { const t = training(st); if (t.stage > 0) st.training = { ...t, stage: t.stage - 1, stageFrom: today(), seq: 0, moved: null }; }),
  level: el => { const k = el.dataset.slot, i = SLOTS[k].ladder.indexOf(el.dataset.to); if (i < 0 || !programOn(state())) return; update(st => { const t = training(st); st.training = { ...t, levels: { ...t.levels, [k]: i } }; }); toast(`${SLOTS[k].name}: ${EX[el.dataset.to].name}`); },
  recovery: el => update(st => { const x = st.sessions[el.dataset.id]; if (x) x.recovery = el.dataset.v; }),
  'tpl-edit': el => templateSheet(el.dataset.id || null),
  'tpl-start': el => { const S = state(), tp = S.templates?.[el.dataset.id]; if (!tp) return; if (canStart(S, 'X', { strength: planTemplate(S, tp).strength })) openReadiness('X', today(), { tpl: el.dataset.id }); },
  ...more.actions,
};
/** Moving the next session: only days that keep the recovery time, with a look at what follows before you confirm. */
export function moveSheet(pre) {
  const S = state(), T = today(), nx = upcoming(S, T, 1, isLong)[0]; if (!nx) return;
  const days = Array.from({ length: 10 }, (_, i) => addDays(T, i)).map(d => ({ d, f: fits(S, nx.key, d, { T, long: isLong }) }));
  openSheet({ title: `Move ${SESSIONS[nx.key].name}`, body: `<p class="sm">Pick a day. Days too close to your last strength session, days you marked unavailable and days you already trained are not offered. One session a day at most.</p><div class="list" style="margin-top:8px">${days.map(({ d, f }) => `<div class="item"><div class="grow"><div class="t">${esc(when(d))}</div>${f.ok ? '' : `<div class="meta">${esc(f.why)}</div>`}</div>${f.ok || f.soft ? `<button class="btn sm ${d === nx.date ? 'pri' : ''}" data-mv="${d}" ${d === nx.date ? 'aria-current="true"' : ''}>${d === nx.date ? 'Planned' : 'Move here'}</button>` : ''}</div>`).join('')}</div><div id="mv-prev"></div>`,
    init: el => { const box = el.querySelector('#mv-prev'), ask = d => { const p = previewMove(S, T, d, isLong);
        box.innerHTML = `<section class="card flat" style="margin-top:12px"><h3>${esc(SESSIONS[nx.key].name)} on ${esc(when(d))}</h3><p class="sm">Then the sessions after it would be:</p><div class="list">${p.after.map(u => `<div class="kv"><span>${esc(SESSIONS[u.key].name)}</span><b>${esc(when(u.date))}</b></div>`).join('')}</div><p class="xs mute">The order stays the same. You can undo this from Calendar.</p><div class="row" style="gap:6px;margin-top:10px"><button class="btn pri sm" data-mv-ok="${d}">Move it</button><button class="btn ghost sm" data-mv-no>Cancel</button></div></section>`;
        box.querySelector('[data-mv-ok]').onclick = () => { confirmMove(nx, d); closeSheet(true); }; box.querySelector('[data-mv-no]').onclick = () => { box.innerHTML = ''; }; box.scrollIntoView?.({ block: 'nearest' }); };
      el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => ask(b.dataset.mv)); if (pre) ask(pre); } });
}
export function confirmMove(nx, d) {
  update(st => { const t = training(st), post = d > nx.date ? [...(t.postponed || []), { key: nx.key, from: nx.date, to: d, at: Date.now() }].slice(-20) : t.postponed; st.training = withSchedule(t, { moved: { key: nx.key, date: d }, postponed: post }, `Moved ${SESSIONS[nx.key].name} to ${shortDate(d)}`); });
  toast(`${SESSIONS[nx.key].name} on ${when(d)}`);
}
function templateSheet(id) {
  const S = state(), tp = id ? S.templates?.[id] : null, t = training(S), cap = Math.min(4, STAGES[t.stage].sets + 1), pick = new Map((tp?.slots || []).map(x => [x.slot, x.sets]));
  openSheet({ title: tp ? 'Change template' : 'New template', wide: true, body: `<form id="tp" class="col" novalidate><label class="field"><span>Name</span><input class="input" name="name" maxlength="40" value="${esc(tp?.name || '')}" placeholder="Short upper body"></label>
    <fieldset class="field" style="border:0;padding:0"><legend class="sm"><b>Movements and sets</b></legend><p class="xs mute">Each one uses the version you\u2019re on now (${esc(STAGES[t.stage].name)} stage), with up to ${cap} sets.</p>
    ${TEMPLATE_SLOTS.map(k => { const id0 = SLOTS[k].ladder[Math.min(t.levels[k] ?? 0, SLOTS[k].ladder.length - 1)], mins = EX[id0].kind === 'mins';
      return `<div class="row between nowrap" style="margin-top:8px"><label class="row nowrap sm"><input type="checkbox" name="s" value="${k}" ${pick.has(k) ? 'checked' : ''}><span><b>${esc(SLOTS[k].name)}</b> \u00b7 ${esc(EX[id0].name)}</span></label>${mins ? '<span class="xs mute">1 block</span>' : `<select class="input" style="width:auto" name="n-${k}" aria-label="Sets of ${esc(SLOTS[k].name)}">${Array.from({ length: cap }, (_, i) => `<option value="${i + 1}" ${(pick.get(k) || STAGES[t.stage].sets) === i + 1 ? 'selected' : ''}>${i + 1} set${i ? 's' : ''}</option>`).join('')}</select>`}</div>`; }).join('')}</fieldset><small class="err" hidden></small></form>`,
    foot: `${tp ? '<button class="btn ghost" data-tp-del>Delete template</button>' : ''}<button class="btn pri" form="tp">Save</button>`,
    init: el => { const f = el.querySelector('#tp');
      el.querySelector('[data-tp-del]')?.addEventListener('click', e => { const b = e.currentTarget; if (b.dataset.sure) { update(st => { delete st.templates[id]; }); closeSheet(true); toast('Template deleted'); return; } b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; });
      f.onsubmit = e => { e.preventDefault(); const err = f.querySelector('.err'), slots = [...f.querySelectorAll('[name=s]:checked')].map(c => ({ slot: c.value, sets: +(f.querySelector(`[name="n-${c.value}"]`)?.value || 1) })), tpl = { name: f.name.value.trim(), slots };
        const bad = checkTemplate(tpl); if (bad) { err.textContent = bad; err.hidden = false; return; }
        update(st => { st.templates ||= {}; st.templates[id || 't' + Date.now().toString(36)] = { ...tpl, created: tp?.created || Date.now() }; }); closeSheet(true); toast('Template saved'); }; } });
}
function settingsSheet() {
  const t = training(state());
  openSheet({ title: 'Program settings', body: `<form id="ps" class="col"><div class="field"><span>Days you can train each week</span><div class="row" style="gap:6px">${DOW3.map((d, i) => `<label class="row nowrap sm"><input type="checkbox" name="d" value="${i}" ${t.days.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div><small class="mute xs">Single days can be marked unavailable in Calendar.</small></div>
    <label class="row nowrap sm"><input type="checkbox" name="avoid" ${t.avoidLong ? 'checked' : ''}><span>Don\u2019t plan sessions on long days</span></label>
    <label class="row nowrap sm"><input type="checkbox" name="sound" ${t.sound ? 'checked' : ''}><span>Sound when rest is over</span></label>
    <label class="row nowrap sm"><input type="checkbox" name="vib" ${t.vibrate ? 'checked' : ''}><span>Vibrate when rest is over (phones that support it)</span></label>
    ${t.cleared ? `<h4 style="margin:10px 0 0">Starting versions</h4><p class="xs mute">Pick the version you start each movement on. Stay within what your doctor cleared.</p>${['push', 'row', 'bar', 'squat', 'hinge', 'core', 'side'].map(k => `<label class="field"><span>${esc(SLOTS[k].name)}</span><select class="input" name="lv-${k}">${SLOTS[k].ladder.map((id, i) => `<option value="${i}" ${(t.levels[k] ?? 0) === i ? 'selected' : ''}>${i + 1}. ${esc(EX[id].name)}</option>`).join('')}</select></label>`).join('')}
    <div class="kv"><span>Medical clearance</span><b>${esc(shortDate(t.cleared.date))}${t.cleared.by ? ` \u00b7 ${esc(t.cleared.by)}` : ''}</b></div>${t.cleared.limits ? `<p class="xs">Doctor\u2019s note: ${esc(t.cleared.limits)}</p>` : ''}<button type="button" class="btn ghost sm" id="ps-off">Turn the program off</button>` : ''}<small class="err" hidden></small></form>`, foot: '<button class="btn pri block" form="ps">Save</button>',
    init: el => { const f = el.querySelector('#ps'); el.querySelector('#ps-off')?.addEventListener('click', () => { update(st => { st.training = { ...training(st), cleared: null }; }); closeSheet(true); toast('Program off'); });
      f.onsubmit = e => { e.preventDefault(); const days = [...f.querySelectorAll('[name=d]:checked')].map(c => +c.value), err = f.querySelector('.err'); if (days.length < 2) { err.textContent = 'Pick at least two days.'; err.hidden = false; return; }
        const lv = {}; f.querySelectorAll('[name^="lv-"]').forEach(s => { lv[s.name.slice(3)] = +s.value; });
        update(st => { const t0 = training(st); st.training = { ...t0, days, avoidLong: f.avoid.checked, sound: f.sound.checked, vibrate: f.vib.checked, moved: null, levels: { ...t0.levels, ...lv } }; }); closeSheet(true); toast('Saved'); }; } });
}
export function watchForm() {
  const T = today(), d = day(T), yd = day(addDays(T, -1));
  openSheet({ title: 'Watch entry', body: `<form id="wf" class="col" novalidate><label class="field"><span>Sleep last night (hours)</span><input class="input" name="sleep" inputmode="decimal" value="${d.sleep ?? ''}" placeholder="7.5" autofocus></label><label class="field"><span>Steps yesterday</span><input class="input" name="steps" inputmode="numeric" value="${yd.steps ?? ''}" placeholder="8000"></label><label class="field"><span>Resting heart rate</span><input class="input" name="rhr" inputmode="numeric" value="${d.rhr ?? ''}" placeholder="62"></label><small class="err" hidden></small></form><p class="note">Sleep is saved on today, steps on yesterday, the way your watch shows them.</p>`, foot: '<button class="btn pri block" form="wf">Save</button>',
    init: el => { el.querySelector('#wf').onsubmit = e => { e.preventDefault(); const f = e.target, err = f.querySelector('.err'), v = n => f[n].value.trim() === '' ? null : +f[n].value;
      const sl = v('sleep'), st = v('steps'), hr = v('rhr'); const bad = sl != null && !(sl >= 0 && sl <= 16) ? 'Sleep has to be between 0 and 16 hours.' : st != null && !(st >= 0 && st <= 100000) ? 'Steps look too high. Check the number.' : hr != null && !(hr >= 30 && hr <= 200) ? 'Resting heart rate is usually between 30 and 200.' : '';
      if (bad) { err.textContent = bad; err.hidden = false; return; }
      putDay(T, x => { if (sl != null) { if (x.sleep == null) xpAdd(x, 'body', 5); x.sleep = Math.round(sl * 2) / 2; } if (hr != null) x.rhr = Math.round(hr); });
      if (st != null) putDay(addDays(T, -1), x => { if (!x.steps) xpAdd(x, 'body', 5); x.steps = Math.round(st); });
      closeSheet(true); toast('Saved'); }; } });
}
const histSheet = (title, key, unit, o = {}) => { const S = state(), T = today(), d30 = lastN(30, o.shift ? addDays(T, -1) : T), v = d30.map(x => S.days[x]?.[key] ?? null), have = v.filter(x => x != null);
  openSheet({ title, wide: true, body: have.length ? `<div class="stats s3">${stat('Average', o.f(avg(have)), `${plural(have.length, 'day')} logged`)}${stat('Best', o.f(o.low ? Math.min(...have) : Math.max(...have)))}${stat('Latest', o.f(have.at(-1)))}</div><div style="margin-top:14px">${(o.kind === 'line' ? line([{ vals: v, color: o.color }], d30.map(shortDate), { label: `${title}, last 30 days`, goal: o.goal, fmt: o.f }) : bars(v, d30.map(shortDate), { label: `${title}, last 30 days`, goal: o.goal, color: o.color, colorOf: o.colorOf, fmt: o.f }))}</div>${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}` : empty('moon', 'No entries yet', 'Enter your watch numbers each morning to see your history.'), foot: '<button class="btn block" data-wf>Enter today\u2019s numbers</button>', init: el => el.querySelector('[data-wf]').onclick = () => watchForm() }); };
export const open = {
  sleep: () => { const s = state(), ss = sleepStats(s.days, s.settings.longDays || [], today()); histSheet('Sleep', 'sleep', 'h', { f: x => `${(+x).toFixed(1)} h`, goal: 7, color: 'var(--mind)', colorOf: v => v < 6 ? 'var(--money)' : 'var(--mind)', note: ss.beforeLong != null ? `Before ${(s.settings.longLabel || 'long day').toLowerCase()}s you sleep ${ss.beforeLong.toFixed(1)} h, other nights ${ss.beforeOther?.toFixed(1)} h.` : '' }); },
  steps: () => histSheet('Steps', 'steps', '', { f: x => fmt(x), goal: 8000, shift: true, color: 'var(--blue)', colorOf: v => v >= 8000 ? 'var(--body)' : 'var(--blue)' }),
  rhr: () => histSheet('Resting heart rate', 'rhr', 'bpm', { f: x => `${Math.round(x)}`, low: true, kind: 'line', color: 'var(--danger)', note: 'A lower resting heart rate over weeks usually means better fitness. One day on its own means little.' }),
  watch: () => watchForm(),
};
