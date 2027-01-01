// Body: today's home workout, progress over time, and the daily watch entry (sleep, steps, resting heart rate).
import { state } from '../core/store.js';
import { today, addDays, lastN, shortDate, niceDate, dow, DOW3 } from '../core/time.js';
import { fmt, plural, avg } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, stat, kv, chip, bar, tile } from '../ui/components.js';
import { bars, line, ring } from '../ui/charts.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { EX, WARM, COOL } from '../calc/workouts.js';
import { sleepStats, streaks } from '../calc/stats.js';
import { day, putDay, xpAdd, planFor, isTrain, isLong } from './shared.js';
export const title = 'Body';
function workoutCard(S, T) {
  const plan = planFor(T), d = day(T), w = d.workout || {}, sets = w.sets || {};
  const total = plan.x.reduce((a, x) => a + x[1], 0), doneSets = Object.values(sets).reduce((a, b) => a + b, 0);
  return `<section class="card"><div class="card-head"><span class="chip body" style="padding:6px">${icon('body').replace('<svg class=""', '<svg style="width:16px;height:16px"')}</span><h3>${esc(plan.n)}</h3><span class="sub">${esc(plan.focus)}</span></div>
  ${w.done ? `<div class="banner ok" role="status"><span class="ic">${icon('check')}</span><div class="grow"><b>Workout done</b><div class="sm">+30 Body${w.push != null ? ` · ${w.push} push-ups` : ''}${w.pull != null ? ` · ${w.pull} rows` : ''}</div></div><button class="btn sm" data-act="undo-workout">Undo</button></div>` : `<div class="row between xs" style="margin-bottom:6px"><span>${doneSets} of ${plural(total, 'set')}</span><span class="mute">${isTrain(T) ? 'Training day' : 'Recovery day'}</span></div>${bar(total ? doneSets / total : 0, 'var(--body)')}`}
  <details class="warm" style="margin-top:12px"><summary><b>Warm-up</b> <span class="mute sm">about 5 minutes</span></summary><ul class="sm">${WARM.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
  <div class="list" style="margin-top:8px">${plan.x.map(([n, s, reps], k) => { const e = EX[n] || {}, got = sets[k] || 0; return `<div class="exercise"><div class="row nowrap"><div class="grow"><b>${esc(n)}</b><div class="sm mute">${s > 1 ? `${s} sets × ` : ''}${esc(reps)}${e.rest ? ` · rest ${e.rest} s` : ''}</div></div><div class="sets" role="group" aria-label="${esc(n)} sets">${Array.from({ length: s }, (_, j) => `<button class="set" data-act="set" data-k="${k}" data-j="${j + 1}" aria-pressed="${got > j}" aria-label="Set ${j + 1}${got > j ? ', done' : ''}" ${w.done ? 'disabled' : ''}>${j + 1}</button>`).join('')}</div></div><details><summary class="sm">How to do it</summary><p class="sm">${esc(e.how || '')}</p>${e.easy ? `<p class="xs"><b>Easier:</b> ${esc(e.easy)} · <b>Harder:</b> ${esc(e.hard)}</p>` : ''}</details></div>`; }).join('')}</div>
  <details class="warm"><summary><b>Cool-down</b></summary><ul class="sm">${COOL.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
  ${w.done ? '' : `<form data-form="finish" class="col" style="margin-top:12px"><div class="grid2"><label class="field"><span>Push-ups in your best set (optional)</span><input class="input" name="push" inputmode="numeric"></label><label class="field"><span>Rows in your best set (optional)</span><input class="input" name="pull" inputmode="numeric"></label></div><button class="btn pri block">${icon('check')} Finish workout</button></form>`}</section>`;
}
function progressCard(S, T) {
  const d56 = lastN(56, T), pushes = d56.map(x => S.days[x]?.workout?.push ?? null), pulls = d56.map(x => S.days[x]?.workout?.pull ?? null), have = pushes.filter(v => v != null);
  const wk = Array.from({ length: 8 }, (_, i) => d56.slice(i * 7, i * 7 + 7).filter(x => S.days[x]?.workout?.done).length), st = streaks(S.days, d => d.workout?.done, T);
  if (have.length < 2) return card('Progress', empty('trend', 'Your progress shows here', 'Write your best set when you finish a workout. After two workouts you\u2019ll see a line.'));
  const first = have[0], last = have.at(-1), idx = pushes.map((v, i) => v != null ? i : -1).filter(i => i >= 0);
  return card('Progress', `<div class="stats s3">${stat('Push-ups', last, `from ${first} eight weeks ago`)}${stat('Workouts', wk.reduce((a, b) => a + b, 0), 'last 8 weeks')}${stat('Best run', plural(st.best, 'day'), 'training days in a row')}</div><h3 style="margin:16px 0 6px">Best set</h3>${line([{ vals: idx.map(i => pushes[i]), color: 'var(--body)' }, { vals: idx.map(i => pulls[i]), color: 'var(--sky)' }], idx.map(i => shortDate(d56[i])), { label: 'Push-ups and rows in your best set', maxLabels: 5 })}<div class="legend"><span><i style="background:var(--body)"></i>Push-ups</span><span><i style="background:var(--sky)"></i>Rows</span></div><h3 style="margin:16px 0 6px">Workouts each week</h3>${bars(wk, wk.map((_, i) => i === 7 ? 'This wk' : `${7 - i} wk ago`), { h: 110, color: 'var(--body)', label: 'Workouts each week, last 8 weeks', maxLabels: 4 })}`, { icon: 'trend', area: 'body' });
}
function watchCard(S, T) {
  const y = addDays(T, -1), d = day(T), yd = day(y), ss = sleepStats(S.days, S.settings.longDays || [], T);
  return card('Watch entry', `<p class="mute sm" style="margin-top:-6px">From your watch app, once a morning: last night's sleep, yesterday's steps and your resting heart rate.</p><div class="tiles t3" style="margin-top:10px">${tile('Sleep', d.sleep != null ? `${d.sleep} h` : '–', 'last night', { open: 'sleep', icon: 'moon', color: 'var(--mind)' })}${tile('Steps', yd.steps ? fmt(yd.steps) : '–', 'yesterday', { open: 'steps', icon: 'steps', color: 'var(--blue)' })}${tile('Resting HR', d.rhr ?? yd.rhr ?? '–', 'beats a minute', { open: 'rhr', icon: 'heart', color: 'var(--danger)' })}</div><button class="btn block" data-act="watch" style="margin-top:12px">${icon('plus')} Enter today's numbers</button>${ss.week != null ? `<p class="note">Sleep this week: ${ss.week.toFixed(1)} h a night. Before ${esc((S.settings.longLabel || 'long day').toLowerCase())}s: ${ss.beforeLong?.toFixed(1) ?? '–'} h.</p>` : ''}`, { icon: 'moon', area: 'mind' });
}
export function render(S, r) {
  const T = today();
  return pageHead('Body', `${isTrain(T) ? 'Training day' : 'Recovery day'} · ${niceDate(T)}`) + `<div class="grid"><div>${workoutCard(S, T)}</div><div>${watchCard(S, T)}${progressCard(S, T)}</div></div>`;
}
export function bind(root, r) {
  root.querySelector('[data-form=finish]')?.addEventListener('submit', e => { e.preventDefault(); const f = e.target, num = v => v.trim() === '' ? null : Math.max(0, Math.round(+v)) || 0;
    putDay(today(), d => { d.workout = { ...(d.workout || {}), done: true, type: planFor(today()).n, push: num(f.push.value), pull: num(f.pull.value) }; xpAdd(d, 'body', 30); }); toast('+30 Body. Workout done'); });
  if (r.rest[0] && open[r.rest[0]]) { const k = r.rest[0]; history.replaceState(null, '', '#/body'); setTimeout(() => open[k](), 0); }
}
export const actions = {
  set: el => { const k = el.dataset.k, j = +el.dataset.j; putDay(today(), d => { d.workout ||= {}; d.workout.sets ||= {}; d.workout.sets[k] = (d.workout.sets[k] || 0) >= j ? j - 1 : j; }, { quiet: false }); },
  'undo-workout': () => putDay(today(), d => { if (d.workout?.done) { d.workout.done = false; xpAdd(d, 'body', -30); } }),
  watch: () => watchForm(),
};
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
