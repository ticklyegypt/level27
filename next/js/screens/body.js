// Body: the adaptive training program (off until medical clearance is recorded), workout history and progress,
// and the daily watch entry (sleep, steps, resting heart rate), which stays as it was.
import { state, update } from '../core/store.js';
import { today, addDays, lastN, shortDate, niceDate, dow, DOW3, DOW, diffDays } from '../core/time.js';
import { fmt, plural, avg } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, stat, kv, chip, bar, tile, banner, seg } from '../ui/components.js';
import { bars, line, groupedBars } from '../ui/charts.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { figure } from '../ui/figures.js';
import { EX, SLOTS, STAGES, SESSIONS, SYMPTOMS, SEQUENCE, training, programOn, planSession, upcoming, fits, stageChecks, slotAdvice, slotSeries, sessionList, doneSessions, running, setsDone, setsPlanned, duration, exStatus } from '../calc/training.js';
import { openReadiness, openRunner, openLog, openClearance, clock, totalMs, target, STOP_TEXT } from '../flows/session.js';
import { sleepStats, streaks } from '../calc/stats.js';
import { day, putDay, xpAdd, isLong } from './shared.js';
export const title = 'Body';
const when = x => x === today() ? 'Today' : x === addDays(today(), 1) ? 'Tomorrow' : niceDate(x);
const exLine = e => `${e.planned} \u00d7 ${target(e)}`;

function runningBanner(S) { const x = running(S); if (!x) return '';
  return banner('timer', x.status === 'paused' ? `${x.name} is paused` : `${x.name} is in progress`, `Started ${x.date === today() ? 'today' : shortDate(x.date)}, ${clock(totalMs(x))} so far. Everything you did is saved.`, `<button class="btn pri sm" data-act="resume" data-id="${esc(x.id)}">Open it</button>`, 'info'); }
function gateCard(S) {
  const t = training(S);
  if (t.paused) return card('Training program paused', `<p class="sm">${esc(t.paused.why)} (${esc(shortDate(t.paused.on))}). Please check with a doctor before you train again, then record the clearance here.</p><div class="row" style="gap:6px;margin-top:10px"><button class="btn pri" data-act="clearance">Record medical clearance</button><button class="btn" data-act="log">Log an activity</button></div>${stopCard()}`, { icon: 'alert', area: 'body' });
  return card('Training program is off', `<p class="sm">The personal training program stays off until you record that a doctor has cleared you for it. Once you have, the program starts at Foundation, on the easiest versions.</p>
    <div class="row" style="gap:6px;margin-top:10px"><button class="btn pri" data-act="clearance">Record medical clearance</button><button class="btn" data-act="log">Log an activity</button></div>
    <p class="note">Until then you can log what you do, read through the exercises below, and keep entering sleep and steps.</p>${stopCard()}`, { icon: 'lock', area: 'body' });
}
const stopCard = () => `<details style="margin-top:12px"><summary class="sm"><b>Warning signs: when to stop</b></summary><ul class="sm">${SYMPTOMS.slice(0, 5).map(s => `<li>${esc(s)}</li>`).join('')}</ul><p class="sm">${esc(STOP_TEXT)}</p></details>`;
function nextCard(S, T) {
  const t = training(S), up = upcoming(S, T, 4, isLong), nx = up[0]; if (!nx) return card('Next session', '<p class="sm">No day fits in the next weeks. Check your training days in Program settings.</p>', { icon: 'body', area: 'body' });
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
    <p class="note">Usually ${esc(c.stage.about)}, but there is no deadline. You move on only when you\u2019re ready, and only when you press the button.</p>
    ${adv.length ? `<h4 style="margin:14px 0 4px">Suggested changes</h4>${adv.map(([k, a]) => `<div class="item"><div class="grow"><div class="t">${a.dir > 0 ? 'Ready for a harder version' : 'Try an easier version'}: ${esc(EX[a.to].name)}</div><div class="meta">${esc(SLOTS[k].name)} \u00b7 ${esc(a.why)}</div></div><button class="btn sm" data-act="level" data-slot="${k}" data-to="${esc(a.to)}">Use it</button></div>`).join('')}<p class="xs mute">Nothing changes until you tap Use it.</p>` : ''}`, { icon: 'flag', area: 'body', action: '<button class="btn ghost sm" data-act="settings">Program settings</button>' });
}
function recoveryAsk(S, T) {
  const x = doneSessions(S).filter(y => y.key !== 'C' && SESSIONS[y.key]?.strength).at(-1);
  if (!x || x.recovery || x.date >= T || diffDays(x.date, T) > 3) return '';
  return banner('heart', `How do you feel after ${x.name.toLowerCase()} on ${shortDate(x.date)}?`, 'This helps plan how hard the next session should be.', `<button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="fresh">Fresh</button><button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="sore">A bit sore</button><button class="btn sm" data-act="recovery" data-id="${esc(x.id)}" data-v="very">Very sore</button>`);
}
function libraryCard(S) {
  const t = training(S), on = programOn(S), keys = ['push', 'row', 'bar', 'squat', 'hinge', 'core', 'side', 'shoulder', 'hangcore'];
  return card('Exercises', `<p class="mute sm" style="margin-top:-6px">Bodyweight and pull-up bar. Each movement has easier and harder versions.${on ? ' The one you\u2019re on is marked.' : ''}</p>${keys.map(k => { const lad = SLOTS[k].ladder, cur = lad[t.levels[k] ?? 0];
    return `<details class="lib"><summary><b>${esc(SLOTS[k].name)}</b> <span class="mute sm">${esc(EX[cur].name)}</span></summary><div class="list">${lad.map((id, i) => `<div class="item lib-item ${id === cur && on ? 'on' : ''}" style="display:block"><div class="row between nowrap"><b class="sm">${i + 1}. ${esc(EX[id].name)}${id === cur && on ? ' \u00b7 yours now' : ''}</b>${on && id !== cur ? `<button class="btn ghost sm" data-act="level" data-slot="${k}" data-to="${id}">Use this</button>` : ''}</div>${figure(id, EX[id].name, EX[id].kind)}<p class="xs">${esc(EX[id].how)}</p></div>`).join('')}</div></details>`; }).join('')}`, { icon: 'book', area: 'body' });
}
function progressCard(S, T, tab) {
  const all = sessionList(S), done = doneSessions(S), prog = done.filter(x => x.key !== 'log'), v1 = Object.values(S.days).filter(d => d.workout?.done).sort((a, b) => a.date.localeCompare(b.date));
  const tabs = seg('Progress view', [['history', 'History'], ['exercise', 'Exercises'], ['sets', 'Sets'], ['time', 'Time'], ['recovery', 'Recovery']], tab);
  let h = '';
  if (tab === 'history') { const rows = [...all.filter(x => ['done', 'partial', 'stopped'].includes(x.status)).map(x => ({ date: x.date, x })), ...v1.map(d => ({ date: d.date, d }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
    h = rows.length ? `<div class="list">${rows.map(r => r.x ? `<div class="item"><div class="grow"><div class="t">${esc(r.x.name)}</div><div class="meta"><span>${esc(shortDate(r.date))}</span>${r.x.key === 'log' ? `<span>${plural(r.x.mins || 0, 'minute')}</span>` : `<span>${setsDone(r.x)} of ${setsPlanned(r.x)} sets</span>${duration(r.x) != null ? `<span>${plural(duration(r.x), 'minute')}</span>` : ''}${r.x.feel?.effort ? `<span>Effort ${r.x.feel.effort}</span>` : ''}`}</div></div><span class="chip ${r.x.status === 'done' ? 'ok' : ''}">${esc({ done: 'Done', partial: 'Partly done', stopped: 'Stopped' }[r.x.status])}</span></div>` : `<div class="item"><div class="grow"><div class="t">${esc(r.d.workout.type || 'Workout')}</div><div class="meta"><span>${esc(shortDate(r.date))}</span>${r.d.workout.push != null ? `<span>Best set ${r.d.workout.push} push-ups</span>` : ''}<span>From the first version</span></div></div><span class="chip ok">Done</span></div>`).join('')}</div>` : empty('trend', 'No workouts yet', 'Sessions you do or log show here, with what you actually did.'); }
  if (tab === 'exercise') { const slots = ['push', 'row', 'bar', 'squat', 'hinge', 'core', 'side'].filter(k => slotSeries(S, k).length), k = slots.includes(view.slot) ? view.slot : slots[0];
    if (!k) h = empty('trend', 'Nothing to show yet', 'Each exercise gets a line once you\u2019ve done it twice.');
    else { const ser = slotSeries(S, k).slice(-20), kind = ser.at(-1).kind;
      h = `${seg('Exercise', slots.map(s => [s, SLOTS[s].name]), k)}${ser.length >= 2 ? line([{ vals: ser.map(p => p.v), color: 'var(--body)' }], ser.map(p => shortDate(p.date)), { label: `${SLOTS[k].name}: best set each session`, maxLabels: 5, fmt: v => kind === 'hold' ? `${v} s` : `${v}` }) : '<p class="sm mute" style="margin:10px 0">One session so far. The line starts after the second.</p>'}<p class="xs mute">Best set each time: ${kind === 'hold' ? 'seconds held' : 'reps'}. Versions done: ${esc([...new Set(ser.map(p => EX[p.id]?.name || p.id))].join(', '))}. A change of version can make the number drop, which is expected.</p>`; } }
  if (tab === 'sets') { const last = prog.slice(-8); h = last.length ? groupedBars(last.map(x => ({ label: shortDate(x.date), vals: [setsPlanned(x), setsDone(x)] })), { label: 'Planned and completed sets, last 8 sessions', colors: ['var(--line)', 'var(--body)'], names: ['Planned', 'Done'] }) + '<div class="legend"><span><i style="background:var(--line)"></i>Planned</span><span><i style="background:var(--body)"></i>Done</span></div>' + `<p class="note">${(() => { const p = last.reduce((a, x) => a + setsPlanned(x), 0), d = last.reduce((a, x) => a + setsDone(x), 0); return `${d} of ${p} planned sets done in these sessions.`; })()}</p>` : empty('trend', 'No sessions yet', 'Planned and done sets show here after your first session.'); }
  if (tab === 'time') { const last = prog.filter(x => duration(x) != null).slice(-12); h = last.length ? bars(last.map(duration), last.map(x => shortDate(x.date)), { label: 'Minutes per session', color: 'var(--body)', maxLabels: 6, fmt: v => `${v} min` }) + `<p class="note">Average ${Math.round(avg(last.map(duration)))} minutes, pauses not counted.</p>` : empty('timer', 'No timed sessions yet', 'Session length shows here after your first session.'); }
  if (tab === 'recovery') { const last = prog.slice(-12); h = last.length ? `${line([{ vals: last.map(x => x.feel?.effort ?? null), color: 'var(--mind)' }], last.map(x => shortDate(x.date)), { label: 'Effort after each session, 1 to 10', maxLabels: 6 })}<div class="list" style="margin-top:8px">${last.slice(-5).reverse().map(x => `<div class="kv"><span>${esc(shortDate(x.date))} \u00b7 ${esc(x.name)}</span><b>${x.readiness ? `Before: ${esc({ fresh: 'fresh', ok: 'OK', tired: 'tired', very: 'very tired' }[x.readiness.energy] || 'OK')}` : ''}${x.recovery ? ` \u00b7 Next day: ${esc({ fresh: 'fresh', sore: 'a bit sore', very: 'very sore' }[x.recovery])}` : ''}</b></div>`).join('')}</div><p class="note">Effort you rated after each session. Aim for most sessions around 6 to 8: hard work, with reps left over.</p>` : empty('heart', 'No sessions yet', 'How sessions felt shows here.'); }
  return card('Progress', tabs + `<div style="margin-top:12px">${h}</div>`, { icon: 'trend', area: 'body' });
}
const view = { tab: 'history', slot: null };
function watchCard(S, T) {
  const y = addDays(T, -1), d = day(T), yd = day(y), ss = sleepStats(S.days, S.settings.longDays || [], T);
  return card('Watch entry', `<p class="mute sm" style="margin-top:-6px">From your watch app, once a morning: last night's sleep, yesterday's steps and your resting heart rate.</p><div class="tiles t3" style="margin-top:10px">${tile('Sleep', d.sleep != null ? `${d.sleep} h` : '–', 'last night', { open: 'sleep', icon: 'moon', color: 'var(--mind)' })}${tile('Steps', yd.steps ? fmt(yd.steps) : '–', 'yesterday', { open: 'steps', icon: 'steps', color: 'var(--blue)' })}${tile('Resting HR', d.rhr ?? yd.rhr ?? '–', 'beats a minute', { open: 'rhr', icon: 'heart', color: 'var(--danger)' })}</div><button class="btn block" data-act="watch" style="margin-top:12px">${icon('plus')} Enter today's numbers</button>${ss.week != null ? `<p class="note">Sleep this week: ${ss.week.toFixed(1)} h a night. Before ${esc((S.settings.longLabel || 'long day').toLowerCase())}s: ${ss.beforeLong?.toFixed(1) ?? '–'} h.</p>` : ''}`, { icon: 'moon', area: 'mind' });
}
export function render(S, r) {
  const T = today(), on = programOn(S);
  return pageHead('Body', `${on ? STAGES[training(S).stage].name + ' stage' : 'Training program off'} \u00b7 ${niceDate(T)}`) + `<div class="banners">${runningBanner(S)}${on ? recoveryAsk(S, T) : ''}</div><div class="grid"><div>${on ? nextCard(S, T) + stageCard(S, T) : gateCard(S)}${libraryCard(S)}</div><div>${watchCard(S, T)}${progressCard(S, T, view.tab)}</div></div>`;
}
export function bind(root, r) {
  root.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => { const n = g.getAttribute('aria-label'); if (n === 'Progress view') view.tab = b.dataset.v; if (n === 'Exercise') view.slot = b.dataset.v; update(() => {}); })));
  if (r.rest[0] && open[r.rest[0]]) { const k = r.rest[0]; history.replaceState(null, '', '#/body'); setTimeout(() => open[k](), 0); }
}
export const actions = {
  start: el => { if (!programOn(state())) return; const x = running(state()); if (x) return openRunner(x.id); openReadiness(el.dataset.key); },
  resume: el => openRunner(el.dataset.id),
  clearance: () => openClearance(), log: () => openLog(), watch: () => watchForm(), settings: () => settingsSheet(),
  move: () => moveSheet(),
  'stage-next': () => { const S = state(), c = stageChecks(S, today()); if (!c.ready || !c.next) return; update(st => { const t = training(st); st.training = { ...t, stage: t.stage + 1, stageFrom: today(), seq: 0, moved: null }; }); toast(`Stage ${training(state()).stage + 1}: ${STAGES[training(state()).stage].name}`); },
  'stage-back': () => update(st => { const t = training(st); if (t.stage > 0) st.training = { ...t, stage: t.stage - 1, stageFrom: today(), seq: 0, moved: null }; }),
  level: el => { const k = el.dataset.slot, i = SLOTS[k].ladder.indexOf(el.dataset.to); if (i < 0) return; update(st => { const t = training(st); st.training = { ...t, levels: { ...t.levels, [k]: i } }; }); toast(`${SLOTS[k].name}: ${EX[el.dataset.to].name}`); },
  recovery: el => update(st => { const x = st.sessions[el.dataset.id]; if (x) x.recovery = el.dataset.v; }),
};
function moveSheet() {
  const S = state(), T = today(), nx = upcoming(S, T, 1, isLong)[0]; if (!nx) return;
  const days = Array.from({ length: 10 }, (_, i) => addDays(T, i)).map(d => ({ d, f: fits(S, nx.key, d, { T, long: isLong }) }));
  openSheet({ title: `Move ${SESSIONS[nx.key].name}`, body: `<p class="sm">Pick a day. Days that are too close to your last strength session are not offered, so your body gets time to recover. One session a day at most.</p><div class="list" style="margin-top:8px">${days.map(({ d, f }) => `<div class="item"><div class="grow"><div class="t">${esc(when(d))}</div>${f.ok ? '' : `<div class="meta">${esc(f.why)}</div>`}</div>${f.ok || f.soft ? `<button class="btn sm ${d === nx.date ? 'pri' : ''}" data-mv="${d}" ${d === nx.date ? 'aria-current="true"' : ''}>${d === nx.date ? 'Planned' : 'Move here'}</button>` : ''}</div>`).join('')}</div>`,
    init: el => el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { update(st => { st.training = { ...training(st), moved: { key: nx.key, date: b.dataset.mv } }; }); closeSheet(true); toast(`${SESSIONS[nx.key].name} on ${when(b.dataset.mv)}`); }) });
}
function settingsSheet() {
  const t = training(state());
  openSheet({ title: 'Program settings', body: `<form id="ps" class="col"><div class="field"><span>Days you can train</span><div class="row" style="gap:6px">${DOW3.map((d, i) => `<label class="row nowrap sm"><input type="checkbox" name="d" value="${i}" ${t.days.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
    <label class="row nowrap sm"><input type="checkbox" name="avoid" ${t.avoidLong ? 'checked' : ''}><span>Don\u2019t plan sessions on long days</span></label>
    <label class="row nowrap sm"><input type="checkbox" name="sound" ${t.sound ? 'checked' : ''}><span>Sound when rest is over</span></label>
    <label class="row nowrap sm"><input type="checkbox" name="vib" ${t.vibrate ? 'checked' : ''}><span>Vibrate when rest is over (phones that support it)</span></label>
    ${t.cleared ? `<div class="kv"><span>Medical clearance</span><b>${esc(shortDate(t.cleared.date))}${t.cleared.by ? ` \u00b7 ${esc(t.cleared.by)}` : ''}</b></div><button type="button" class="btn ghost sm" id="ps-off">Turn the program off</button>` : ''}<small class="err" hidden></small></form>`, foot: '<button class="btn pri block" form="ps">Save</button>',
    init: el => { const f = el.querySelector('#ps'); el.querySelector('#ps-off')?.addEventListener('click', () => { update(st => { st.training = { ...training(st), cleared: null }; }); closeSheet(true); toast('Program off'); });
      f.onsubmit = e => { e.preventDefault(); const days = [...f.querySelectorAll('[name=d]:checked')].map(c => +c.value), err = f.querySelector('.err'); if (days.length < 2) { err.textContent = 'Pick at least two days.'; err.hidden = false; return; }
        update(st => { st.training = { ...training(st), days, avoidLong: f.avoid.checked, sound: f.sound.checked, vibrate: f.vib.checked, moved: null }; }); closeSheet(true); toast('Saved'); }; } });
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
