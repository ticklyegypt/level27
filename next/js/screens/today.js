// Today: the command center. It answers what day it is, what matters most, what's left, how it's going and what's next.
import { state, update } from '../core/store.js';
import { today, minsNow, niceDate, shortDate, addDays, dow, monthKey, lastN, hm, isoWeek, monthName, DOW3 } from '../core/time.js';
import { fmt, egp, pct, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { card, tile, stat, kv, chip, areaChip, bar, empty, banner, tick } from '../ui/components.js';
import { ring, bars, line } from '../ui/charts.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { levelOf, totalXP, AREAS } from '../calc/xp.js';
import { service } from '../calc/service.js';
import { monthMoney, moneyLeft } from '../calc/money.js';
import { prayerTimes, PRAYERS } from '../calc/prayers.js';
import { podByDay, podReadings } from '../calc/pod.js';
import { insights } from '../calc/insights.js';
import { suggestions } from '../calc/suggestions.js';
import { day, putDay, xpAdd, isLong, isTrain, planFor, dayType, todayList, toggleTask, newTask, tasks } from './shared.js';
import { openCheckin } from '../flows/checkin.js';
import { openReview } from '../flows/review.js';
import { openBreath } from '../flows/breathe.js';
import { printPaper } from '../flows/paper.js';
import { taskForm } from '../flows/taskform.js';
export const title = 'Today';

function heroCard(S, T) {
  const d = day(T), light = d.light ?? isLong(T), L = levelOf(totalXP(S.days));
  return `<section class="card hero"><div class="row nowrap" style="align-items:flex-start"><div class="grow"><p class="mute sm">${esc(greeting())}, ${esc(S.settings.name)}</p><h1 style="margin-top:4px">${esc(niceDate(T))}</h1><div class="row" style="margin-top:12px;gap:8px">${chip(dayType(T))}${isTrain(T) ? chip('Training day') : ''}<button class="btn ghost sm" data-act="light" aria-pressed="${light}">${light ? 'Light day: on' : 'Light day: off'}</button></div></div>${ring(L.p, 104, { w: 8, color: '#fff', track: 'rgba(255,255,255,.22)', label: `Level ${L.l}, ${Math.round(L.p * 100)}% to level ${L.l + 1}`, center: `<span class="xs" style="opacity:.85">LVL</span><br><b class="num" style="font-size:30px">${L.l}</b>` })}</div><div style="margin-top:16px"><div class="row between xs" style="opacity:.9"><span>${fmt(totalXP(S.days))} XP</span><span>${fmt(L.toNext)} XP to level ${L.l + 1}</span></div><div style="margin-top:6px">${bar(L.p, '#fff')}</div></div></section>`;
}
const greeting = () => { const m = minsNow(); return m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : 'Good evening'; };

function countdownCard(S, T) {
  const sv = service(S.settings.countdown, S.settings.longDays || [], T);
  if (!sv) return card('Countdown', empty('flag', 'No countdown yet', 'Count down to a date that matters, like the end of your service.', '<button class="btn pri sm" data-act="edit-countdown">Set a countdown</button>'));
  const cd = S.settings.countdown, nextM = sv.milestones.find(m => m.date);
  if (sv.left < 0) return card(cd.label, `<p>That was ${plural(-sv.left, 'day')} ago. Well done. You can set a new countdown any time.</p><button class="btn sm" data-act="edit-countdown" style="margin-top:12px">New countdown</button>`);
  return card(cd.label, `<div class="row nowrap" style="align-items:flex-end"><div class="grow"><div class="num" style="font-size:40px;line-height:1">${sv.left === 0 ? 'Today' : fmt(sv.left)}<span class="mute" style="font-size:16px;font-weight:600"> ${sv.left === 0 ? '' : sv.left === 1 ? 'day left' : 'days left'}</span></div><p class="mute sm" style="margin-top:4px">Until ${esc(niceDate(cd.date))}, ${esc(cd.date.slice(0, 4))} · ${sv.weeks.toFixed(1)} weeks</p></div><div class="num" style="font-size:28px;color:var(--blue)">${pct(sv.pc)}</div></div>
  <div style="margin-top:12px">${bar(sv.pc, 'linear-gradient(90deg,var(--blue),var(--sky))')}</div>
  <div class="stats s4" style="margin-top:16px">${stat('Service days done', fmt(sv.served), sv.extra ? `incl. ${sv.extra} extra` : '')}${stat('Service days left', fmt(sv.futureDays))}${stat('Blocks left', fmt(sv.blocks.length), (S.settings.longLabel || 'Long day').toLowerCase() + 's')}${stat('Next milestone', nextM ? `${nextM.p}%` : 'Done', nextM ? shortDate(nextM.date) : '')}</div>
  ${sv.servicePc != null ? `<p class="note">By calendar, ${pct(sv.calendarPc)} of the time has passed.</p>` : `<p class="note"><button class="btn text sm" data-act="edit-countdown">Add your start date</button> to count service days.</p>`}`, { tap: 'countdown', icon: 'flag' });
}

function prioritiesCard(S, T) {
  const list = todayList(), open = list.filter(t => !t.done), done = list.filter(t => t.done), light = day(T).light ?? isLong(T);
  const main = list.find(t => t.main) || open[0], rest = list.filter(t => t !== main), secondary = rest.filter(t => !t.done).slice(0, 2), more = Math.max(0, open.length - 1 - secondary.length);
  const row = t => `<div class="item ${t.done ? 'done' : ''}">${tick(t.done, `data-act="tick" data-id="${esc(t.id)}"`, `${t.done ? 'Done' : 'Mark done'}, ${t.title}`)}<div class="grow"><div class="t">${esc(t.title)}</div><div class="meta">${areaChip(t.area || 'mind')}${t.priority === 'high' ? '<span class="chip warn">High</span>' : ''}${t.first && t.first < T && !t.done ? `<span>Moved ${plural(Math.round((Date.parse(T) - Date.parse(t.first)) / 864e5), 'day')}</span>` : ''}</div></div><button class="btn ghost icon-btn sm" data-act="task-menu" data-id="${esc(t.id)}" aria-label="Options for ${esc(t.title)}">${icon('more')}</button></div>`;
  const mainHtml = main ? `<section class="card main-task"><div class="row between"><span class="chip info">Main priority</span><span class="xs mute">${open.length ? plural(open.length, 'task') + ' open' : 'All done today'} · ${done.length} done</span></div><div class="row nowrap" style="margin-top:12px;align-items:flex-start">${tick(main.done, `data-act="tick" data-id="${esc(main.id)}" style="width:32px;height:32px;margin-top:2px"`, `${main.done ? 'Done' : 'Mark done'}, ${main.title}`)}<div class="grow"><div class="t" style="${main.done ? 'text-decoration:line-through;color:var(--ink-2)' : ''}">${esc(main.title)}</div><div class="meta" style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">${areaChip(main.area || 'mind')}<span class="chip">${esc(main.space === 'work' ? S.settings.workName : 'Personal')}</span></div></div><button class="btn ghost icon-btn sm" data-act="task-menu" data-id="${esc(main.id)}" aria-label="Options for ${esc(main.title)}">${icon('more')}</button></div></section>`
    : `<section class="card main-task">${empty('target', 'What matters most today?', 'Pick one main thing. Everything else can wait.', '<button class="btn pri sm" data-act="add-main">Set the main thing</button>')}</section>`;
  const secHtml = light ? (open.length > 1 ? `<p class="mute sm" style="margin:8px 4px">Light day: ${plural(open.length - (main && !main.done ? 1 : 0), 'other task')} out of sight.</p>` : '')
    : card('Next up', `<div class="list">${secondary.map(row).join('') || `<p class="mute sm">Nothing else today. That's fine.</p>`}${done.filter(t => t !== main).map(row).join('')}</div>${more ? `<a class="btn text sm" href="#/plan/today" style="margin-top:8px">${plural(more, 'more task')} today</a>` : ''}<button class="btn ghost sm" data-act="add-task" style="margin-top:8px">${icon('plus')} Add a task</button>`, { tap: 'tasks', icon: 'list' });
  return mainHtml + secHtml;
}

function tilesRow(S, T) {
  const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm), d = day(T), plan = planFor(T), yd = day(addDays(T, -1));
  return `<div class="tiles t5" style="margin:16px 0">${tile('Money left', fmt(ml.value), ml.kind === 'actual' ? `Expected ${fmt(mm.expected)}` : 'Expected · report it', { open: 'money', icon: 'money', color: 'var(--money)' })}${tile('Workout', d.workout?.done ? 'Done' : esc(plan.n), d.workout?.done ? '+30 Body' : isTrain(T) ? 'Today' : 'Recovery', { open: 'workout', icon: 'body', color: 'var(--body)' })}${tile('Water', `${d.water || 0}<span class="mute" style="font-size:14px"> / ${S.settings.waterGoal || 8}</span>`, 'glasses', { open: 'water', icon: 'drop', color: 'var(--sky)' })}${tile('Steps yesterday', yd.steps ? fmt(yd.steps) : '–', yd.steps ? (yd.steps >= 8000 ? 'Goal reached' : 'Goal 8,000') : 'Not entered', { open: 'watch', icon: 'steps', color: 'var(--blue)' })}${tile('Sleep', d.sleep != null ? `${d.sleep} h` : '–', d.sleep != null ? 'last night' : 'Not entered', { open: 'sleep', icon: 'moon', color: 'var(--mind)' })}</div>`;
}

function insightsCard(S, T) {
  const r = insights(S, T, S.ui?.dismissed || []);
  if (!r.enough) return card('Insights', empty('spark', 'Not enough data yet', `Insights start after a week of use. You have ${plural(r.daysLogged, 'day')} so far.`), { icon: 'spark', area: 'mind' });
  if (!r.items.length) return card('Insights', `<p class="mute sm">Nothing stands out right now. Insights appear when your data shows a clear pattern.</p>`, { icon: 'spark', area: 'mind' });
  return card('Insights', `<div class="list">${r.items.map(x => `<div class="item" style="align-items:flex-start"><span class="chip ${x.area}" style="padding:6px;margin-top:2px">${icon(x.area === 'money' ? 'money' : x.area === 'body' ? 'body' : x.area === 'career' ? 'brief' : 'spark').replace('<svg class=""', '<svg style="width:16px;height:16px"')}</span><div class="grow"><div class="t">${esc(x.title)}</div><div class="sm mute" style="margin-top:2px">${esc(x.detail)}</div><div class="xs mute" style="margin-top:4px">Based on: ${esc(x.basis)}</div></div><button class="btn ghost icon-btn sm" data-act="dismiss-insight" data-id="${esc(x.id)}" aria-label="Dismiss this insight">${icon('x')}</button></div>`).join('')}</div>`, { icon: 'spark', area: 'mind', sub: `${r.items.length} of ${r.total}` });
}

function ideasCard(S, T) {
  const d = day(T); if (d.sugClosed) return `<p class="mute sm" style="margin:8px 4px">Ideas are hidden for today. <button class="btn text sm" data-act="ideas-show">Show them</button></p>`;
  const ids = suggestions(S, T, isLong(T));
  return card('Ideas for today', `<p class="mute sm" style="margin-top:-6px">${isLong(T) ? 'A long day, so just a few light ones.' : 'Pick what fits today. Only what you add goes on your list.'}</p><div class="list" style="margin-top:6px">${ids.map((x, i) => `<div class="item"><span class="dot" style="background:var(--${x.area})"></span><div class="grow"><div class="t">${esc(x.title)}</div><div class="meta">${esc(x.why)}</div></div><button class="btn sm" data-act="idea-add" data-i="${i}">Add</button><button class="btn ghost icon-btn sm" data-act="idea-hide" data-i="${i}" aria-label="Not today: ${esc(x.title)}">${icon('x')}</button></div>`).join('') || '<p class="mute sm">No more ideas today.</p>'}</div>`, { icon: 'spark', area: 'career', action: `<button class="btn ghost sm" data-act="ideas-more">Different ideas</button><button class="btn ghost sm" data-act="ideas-hide">Hide</button>` });
}

function prayersCard(S, T) {
  const p = prayerTimes(S.settings.city, T), d = day(T), m = minsNow(), nx = PRAYERS.find(k => p[k] > m);
  return card('Prayer times', `<div class="prayers">${PRAYERS.map(k => `<button data-act="pray" data-k="${k}" aria-pressed="${(d.prayers || []).includes(k)}" class="${k === nx ? 'next' : ''}" aria-label="${k} at ${hm(p[k])}${(d.prayers || []).includes(k) ? ', prayed' : ''}${k === nx ? ', next' : ''}"><span>${k}</span><b>${hm(p[k]).replace(' ', '\u00a0')}</b></button>`).join('')}</div><p class="note">${esc(S.settings.city)} · Cairo time. Tap a prayer once you've prayed it. Calculated times can differ from your mosque by a few minutes.</p>`, { tap: 'prayers', icon: 'pray', area: 'faith', sub: `${(d.prayers || []).length} of 5` });
}

function waterCard(S, T) { const d = day(T), g = S.settings.waterGoal || 8; return card('Water', `<div class="drops">${Array.from({ length: g }, (_, i) => `<button data-act="water" data-n="${i + 1}" aria-pressed="${(d.water || 0) > i}" aria-label="${i + 1} glass${i ? 'es' : ''}"></button>`).join('')}</div>`, { tap: 'water', icon: 'drop', sub: `${d.water || 0} of ${g}` }); }

function podCard(S, T) {
  const by = podByDay(S.days), r = podReadings(S.days), prev = r.filter(x => x.date < T).at(-1), d = day(T), w = lastN(7, T).map(x => by[x] ?? null), have = w.filter(v => v != null), avg7 = have.length ? Math.round(have.reduce((a, b) => a + b, 0) / have.length) : null;
  return card('Pod log', `<p class="mute sm" style="margin-top:-6px">Type the number your pod shows, once a day. ${prev ? `Last reading ${fmt(prev.pod)} on ${esc(shortDate(prev.date))}.` : 'The first reading starts the count.'}</p><form class="row nowrap" data-form="pod" style="margin-top:10px"><label class="sr" for="podv">Number on the pod</label><input class="input" id="podv" name="v" inputmode="numeric" placeholder="${prev ? fmt(prev.pod) : 'Number on the pod'}" value="${d.pod ?? ''}"><button class="btn pri">Save</button></form>${have.length ? `<div style="margin-top:12px">${bars(w, lastN(7, T).map(x => DOW3[dow(x)]), { h: 90, label: 'Puffs a day, last 7 days', color: 'var(--sky)' })}</div><p class="sm" style="margin-top:6px">${avg7 != null ? `About ${fmt(avg7)} puffs a day over the days you logged this week.` : ''}</p>` : ''}`, { tap: 'pod', icon: 'pod', sub: by[T] != null ? `${fmt(by[T])} today` : '' });
}

function banners(S, T) {
  const d = day(T), m = minsNow(); let h = '';
  if (m >= 18 * 60 && !d.checked) h += banner('moon', 'Your evening check-in is open', 'About three minutes, then you\u2019re done for the day.', '<button class="btn pri sm" data-act="checkin">Start</button>');
  if (dow(T) === 5 && m >= 16 * 60 && !d.review) h += banner('calendar', 'Friday check-in', 'Plan next week in about 15 minutes. Your tree grows a branch.', '<button class="btn pri sm" data-act="review">Start</button>');
  return h;
}

export function render(S) {
  const T = today();
  return `<div class="grid" style="margin-top:16px">${heroCard(S, T)}<div>${banners(S, T)}${countdownCard(S, T)}</div></div>
  <div class="grid"><div>${prioritiesCard(S, T)}</div><div>${insightsCard(S, T)}</div></div>
  ${tilesRow(S, T)}
  <div class="grid"><div>${ideasCard(S, T)}</div><div>${prayersCard(S, T)}${waterCard(S, T)}</div><div class="span">${podCard(S, T)}</div></div>
  <div class="row no-print" style="margin:16px 0 8px"><button class="btn" data-act="paper">${icon('print')} Print today's paper</button><button class="btn ghost" data-act="breathe">${icon('wind')} Breathe for 2 minutes</button>${!day(T).checked ? '<button class="btn ghost" data-act="checkin">' + icon('moon') + ' Do my check-in</button>' : ''}${dow(T) === 5 && !day(T).review ? '<button class="btn ghost" data-act="review">' + icon('calendar') + ' Friday check-in</button>' : ''}</div>`;
}

export function bind(root) {
  root.querySelector('[data-form=pod]')?.addEventListener('submit', e => { e.preventDefault(); const v = e.target.v.value.trim(); if (v === '' || !(+v >= 0)) { toast('Type the number shown on your pod.'); return; } putDay(today(), d => { d.pod = Math.round(+v); }); toast('Saved'); });
}

export const actions = {
  light: () => { const T = today(); const cur = day(T).light ?? isLong(T); putDay(T, d => { d.light = !cur; }); },
  tick: el => toggleTask(el.dataset.id),
  'add-main': () => taskForm({ main: true }), 'add-task': () => taskForm({}),
  'task-menu': el => { const t = state().tasks[el.dataset.id]; if (!t) return; const id = el.dataset.id; openSheet({ title: t.title, body: `<div class="col">${!t.main ? '<button class="btn block" data-act="tm-main">Make it the main priority</button>' : '<button class="btn block" data-act="tm-unmain">Stop being the main priority</button>'}<button class="btn block" data-act="tm-tomorrow">Move to tomorrow</button><button class="btn block" data-act="tm-edit">Edit</button><button class="btn ghost block" data-act="tm-drop">Let it go</button></div><p class="note">Letting a task go keeps it in your history. Nothing is deleted.</p>`, init: el2 => {
    const T = today(), act = (n, f) => el2.querySelector(`[data-act=${n}]`)?.addEventListener('click', e => { e.stopPropagation(); f(); closeSheet(true); });
    act('tm-main', () => update(st => { for (const x of Object.values(st.tasks)) if (x.main && (x.date === T || x.date < T)) x.main = false; st.tasks[id].main = true; st.tasks[id].date = T; }));
    act('tm-unmain', () => update(st => { st.tasks[id].main = false; }));
    act('tm-tomorrow', () => { update(st => { st.tasks[id].date = addDays(T, 1); st.tasks[id].main = false; }); toast('Moved to tomorrow', { label: 'Undo', run: () => update(st => { st.tasks[id].date = T; }) }); });
    act('tm-edit', () => taskForm({ id }));
    act('tm-drop', () => { update(st => { st.tasks[id].dropped = true; st.tasks[id].status = 'dropped'; const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, 'mind', 2); }); toast('Let go', { label: 'Undo', run: () => update(st => { st.tasks[id].dropped = false; st.tasks[id].status = 'open'; }) }); });
  } }); },
  'dismiss-insight': el => { update(st => { st.ui.dismissed = [...(st.ui.dismissed || []).filter(d => d.week === isoWeek(today())), { id: el.dataset.id, week: isoWeek(today()) }]; }); toast('Hidden for this week'); },
  'idea-add': el => { const T = today(), x = suggestions(state(), T, isLong(T))[+el.dataset.i]; if (!x) return; const inbox = tasks().find(t => !t.date && !t.done && !t.dropped && t.title === x.title); if (inbox) update(st => { st.tasks[inbox.id].date = T; st.tasks[inbox.id].first = T; }); else newTask({ title: x.title, area: x.area }); toast('Added to today'); },
  'idea-hide': el => { const T = today(), x = suggestions(state(), T, isLong(T))[+el.dataset.i]; if (x) putDay(T, d => { d.sugHidden = [...(d.sugHidden || []), x.title]; }); },
  'ideas-more': () => putDay(today(), d => { d.sugSeed = (d.sugSeed || 0) + 1; }), 'ideas-hide': () => putDay(today(), d => { d.sugClosed = true; }), 'ideas-show': () => putDay(today(), d => { d.sugClosed = false; }),
  pray: el => { const k = el.dataset.k; putDay(today(), d => { d.prayers ||= []; if (d.prayers.includes(k)) { d.prayers = d.prayers.filter(x => x !== k); xpAdd(d, 'faith', -4); } else { d.prayers.push(k); xpAdd(d, 'faith', 4); } }); },
  water: el => { const n = +el.dataset.n; putDay(today(), d => { const old = d.water || 0, nw = old === n ? n - 1 : n; d.water = nw; xpAdd(d, 'body', nw - old); }); },
  checkin: () => openCheckin(), review: () => openReview(), breathe: () => openBreath(false), paper: () => printPaper(today()),
  'edit-countdown': () => import('../flows/settings.js').then(m => m.countdownSheet()),
};

// Detail pages, opened by tapping a card.
export const open = {
  countdown: () => { const S = state(), T = today(), sv = service(S.settings.countdown, S.settings.longDays || [], T); if (!sv) return; const cd = S.settings.countdown;
    const months = Object.entries(sv.byMonth);
    openSheet({ title: cd.label, wide: true, body: `<div class="stats s3">${stat('Days left', fmt(sv.left), `until ${shortDate(cd.date)}`)}${stat('Weeks left', sv.weeks.toFixed(1))}${stat('Done', pct(sv.pc), sv.servicePc != null ? 'of service days' : 'of the calendar')}${stat('Service days done', fmt(sv.served), `${sv.usual} usual + ${sv.extra} extra`)}${stat('Service days left', fmt(sv.futureDays))}${stat('Blocks left', fmt(sv.blocks.length))}</div>
      <h3 style="margin:20px 0 8px">Timeline</h3><div class="timeline">${cd.from ? `<div class="tl done"><b>Started</b><div class="sm mute">${esc(niceDate(cd.from))}, ${cd.from.slice(0, 4)}</div></div>` : ''}${(cd.extra || []).map(e => `<div class="tl done"><b>Extra time</b><div class="sm mute">${esc(shortDate(e.from))} to ${esc(shortDate(e.to))}, every day but Friday</div></div>`).join('')}<div class="tl now"><b>Today · ${pct(sv.pc)}</b><div class="sm mute">${esc(niceDate(T))}</div></div>${sv.milestones.filter(m => m.date).map(m => `<div class="tl"><b>${m.p}% done</b><div class="sm mute">${esc(niceDate(m.date))}</div></div>`).join('')}<div class="tl"><b>Last day</b><div class="sm mute">${esc(niceDate(cd.date))}, ${cd.date.slice(0, 4)}</div></div></div>
      <h3 style="margin:20px 0 8px">Service days left each month</h3>${months.length ? bars(months.map(m => m[1]), months.map(m => monthName(m[0]).slice(0, 3)), { label: 'Service days left each month', h: 120 }) : '<p class="mute sm">None left.</p>'}
      <h3 style="margin:20px 0 8px">Next blocks</h3>${sv.blocks.slice(0, 6).map((b, i) => kv(i === 0 && b[0] === T ? 'Now' : `Block ${i + 1}`, `${esc(shortDate(b[0]))}${b[1] !== b[0] ? ' to ' + esc(shortDate(b[1])) : ''}`)).join('') || '<p class="mute sm">No blocks left.</p>'}`,
      foot: '<button class="btn block" data-act="edit-countdown">Edit dates</button>', init: el => el.querySelector('[data-act=edit-countdown]').addEventListener('click', e => { e.stopPropagation(); import('../flows/settings.js').then(m => m.countdownSheet()); }) }); },
  tasks: () => { location.hash = '#/plan/today'; },
  money: () => { location.hash = '#/money'; }, workout: () => { location.hash = '#/body'; },
  water: () => { const S = state(), d14 = lastN(14), v = d14.map(x => S.days[x]?.water ?? null), g = S.settings.waterGoal || 8, full = v.filter(x => x >= g).length; openSheet({ title: 'Water', body: `<div class="stats s3">${stat('Today', `${day(today()).water || 0} / ${g}`)}${stat('A day', (v.filter(x => x != null).reduce((a, b) => a + b, 0) / Math.max(1, v.filter(x => x != null).length)).toFixed(1), 'last 14 days')}${stat('All glasses', full, 'of the last 14 days')}</div><h3 style="margin:20px 0 8px">Glasses a day</h3>${bars(v, d14.map(shortDate), { goal: g, goalLabel: 'Goal', label: 'Glasses of water a day, last 14 days', colorOf: x => x >= g ? 'var(--body)' : 'var(--sky)' })}` }); },
  watch: () => { location.hash = '#/body/watch'; }, sleep: () => { location.hash = '#/body/sleep'; },
  prayers: () => { const S = state(), d30 = lastN(30), cnt = PRAYERS.map(k => d30.filter(x => (S.days[x]?.prayers || []).includes(k)).length), all5 = d30.filter(x => (S.days[x]?.prayers || []).length >= 5).length, d7 = lastN(7);
    openSheet({ title: 'Prayers', wide: true, body: `<div class="stats s3">${stat('All five', all5, 'days in the last 30')}${stat('Marked', cnt.reduce((a, b) => a + b, 0), 'prayers, last 30 days')}${stat('Today', `${(day(today()).prayers || []).length} of 5`)}</div><h3 style="margin:20px 0 8px">Last 7 days</h3><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th></th>${PRAYERS.map(k => `<th class="xs mute" style="padding:6px">${k.slice(0, 3)}</th>`).join('')}</tr>${d7.map(x => `<tr><td class="xs" style="padding:6px 4px;white-space:nowrap">${DOW3[dow(x)]} ${esc(shortDate(x))}</td>${PRAYERS.map(k => `<td style="text-align:center">${(S.days[x]?.prayers || []).includes(k) ? '<span style="color:var(--faith)" aria-label="prayed">●</span>' : '<span class="mute" aria-label="not marked">·</span>'}</td>`).join('')}</tr>`).join('')}</table></div><h3 style="margin:20px 0 8px">Each prayer, last 30 days</h3>${bars(cnt, PRAYERS, { h: 110, color: 'var(--faith)', label: 'Days each prayer was marked, last 30 days' })}` }); },
  pod: () => { const S = state(), by = podByDay(S.days), r = podReadings(S.days), d30 = lastN(30), v = d30.map(x => by[x] ?? null), have = v.filter(x => x != null);
    openSheet({ title: 'Pod log', wide: true, body: `<div class="stats s3">${stat('Today', by[today()] != null ? fmt(by[today()]) : '–', 'puffs')}${stat('A day', have.length ? fmt(have.reduce((a, b) => a + b, 0) / have.length) : '–', `over ${plural(have.length, 'logged day')}`)}${stat('Pod shows', r.length ? fmt(r.at(-1).pod) : '–', 'last reading')}</div><h3 style="margin:20px 0 8px">Puffs a day, last 30 days</h3>${have.length ? bars(v, d30.map(shortDate), { label: 'Puffs a day, last 30 days', color: 'var(--sky)' }) : '<p class="mute sm">Log two readings to see puffs a day.</p>'}<h3 style="margin:20px 0 8px">Readings</h3>${r.slice(-10).reverse().map(x => kv(niceDate(x.date), `${fmt(x.pod)}${by[x.date] != null ? ` <span class="mute xs">(${fmt(by[x.date])})</span>` : ''}`)).join('') || '<p class="mute sm">No readings yet.</p>'}<p class="note">This log only counts. It gives no points or badges.</p>` }); },
};
