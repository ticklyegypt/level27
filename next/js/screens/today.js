// Today: the command center. It answers what day it is, what matters most, what's left, how it's going and what's next.
import { state, update } from '../core/store.js';
import { today, minsNow, niceDate, shortDate, addDays, dow, monthKey, lastN, hm, isoWeek, monthName, DOW3, diffDays } from '../core/time.js';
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
import { insights } from '../calc/insights.js';
import { podByDay, podReadings } from '../calc/pod.js';
import { buildSuggestions } from '../calc/suggestions.js';
import { priorities, waited } from '../calc/plan.js';
import { wellbeingWeek } from '../calc/checkins.js';
import { daySummary, summaryLine } from '../calc/daysum.js';
import { activeReminders } from '../core/reminders.js';
import { programOn, upcoming, trainedOn, SESSIONS } from '../calc/training.js';
import { day, putDay, xpAdd, isLong, isTrain, planFor, dayType, todayList, toggleTask, newTask, tasks, setRank, newDay } from './shared.js';
import { openCheckin, openMorningCheckin, openWeeklyWellbeing } from '../flows/checkin.js';
import { openReview } from '../flows/review.js';
import { openBreath } from '../flows/breathe.js';
import { printPaper } from '../flows/paper.js';
import { taskForm } from '../flows/taskform.js';
export const title = 'Today';

function heroCard(S, T) {
  const d = day(T), light = d.light ?? isLong(T), L = levelOf(totalXP(S.days)), w = dow(T), work = !isLong(T) && w !== 5, xpToday = Object.values(d.xp || {}).reduce((a, b) => a + b, 0);
  const pill = (txt, on = true) => `<span class="chip hero-chip${on ? '' : ' off'}">${esc(txt)}</span>`;
  return `<section class="card hero"><div class="row nowrap" style="align-items:flex-start"><div class="grow"><p class="sm" style="opacity:.9">${esc(greeting())}, ${esc(S.settings.name)}</p><h1 style="margin-top:4px">${esc(niceDate(T))}</h1>
  <div class="row" style="margin-top:12px;gap:6px" aria-label="About today">${pill(dayType(T))}${pill(work ? `${S.settings.workName || 'Work'}: yes` : `${S.settings.workName || 'Work'}: no`, work)}${isLong(T) ? pill(S.settings.longLabel || 'Long day') : ''}${(() => { const tr = programOn(S) ? trainedOn(S, T) || upcoming(S, T, 1, isLong)[0]?.date === T : isTrain(T); return pill(tr ? 'Training day' : 'Rest day', tr); })()}</div>
  <div class="row" style="margin-top:10px;gap:8px"><button class="btn hero-btn sm" data-act="light" aria-pressed="${light}">${icon(light ? 'check' : 'moon')} Light day: ${light ? 'on' : 'off'}</button><span class="xs" style="opacity:.85">${light ? 'Only your main priority shows.' : ''}</span></div></div>
  ${ring(L.p, 104, { w: 8, color: '#fff', track: 'rgba(255,255,255,.22)', label: `Level ${L.l}, ${Math.round(L.p * 100)}% to level ${L.l + 1}`, center: `<span class="xs" style="opacity:.85">LVL</span><br><b class="num" style="font-size:30px">${L.l}</b>` })}</div>
  <div style="margin-top:16px"><div class="row between xs" style="opacity:.95"><span>${fmt(totalXP(S.days))} XP · +${fmt(xpToday)} today</span><span>${fmt(L.toNext)} XP to level ${L.l + 1}</span></div><div style="margin-top:6px">${bar(L.p, '#fff')}</div></div></section>`;
}
const greeting = () => { const m = minsNow(); return m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : 'Good evening'; };

/** The whole service on one line: start, extra time, today, milestones and the last day. */
function timeline(cd, sv, T) {
  const a = cd.from || T, z = cd.date, span = Math.max(1, diffDays(a, z)), at = x => Math.max(0, Math.min(100, diffDays(a, x) / span * 100));
  const ex = (cd.extra || []).filter(e => e.from && e.to).map(e => `<i class="tl-ex" style="left:${at(e.from)}%;width:${Math.max(0.6, at(e.to) - at(e.from))}%" title="Extra time ${esc(shortDate(e.from))} to ${esc(shortDate(e.to))}"></i>`).join('');
  const ms = sv.milestones.filter(m => m.date).map(m => `<i class="tl-m" style="left:${at(m.date)}%" title="${m.p}% on ${esc(shortDate(m.date))}"></i>`).join('');
  return `<div class="tl-bar" role="img" aria-label="Timeline from ${esc(shortDate(a))} to ${esc(shortDate(z))}: today is ${Math.round(at(T))}% of the way${(cd.extra || []).length ? `, with ${plural(cd.extra.length, 'extra time period')}` : ''}"><i class="tl-done" style="width:${at(T)}%"></i>${ex}${ms}<i class="tl-now" style="left:${at(T)}%"></i></div><div class="row between xs mute" style="margin-top:4px"><span>${esc(shortDate(a))}${cd.from ? ` ${a.slice(0, 4)}` : ''}</span><span>Today</span><span>${esc(shortDate(z))} ${z.slice(0, 4)}</span></div>`;
}
function countdownCard(S, T) {
  const sv = service(S.settings.countdown, S.settings.longDays || [], T);
  if (!sv) return card('Countdown', empty('flag', 'No countdown yet', 'Count down to a date that matters, like the end of your service.', '<button class="btn pri sm" data-act="edit-countdown">Set a countdown</button>'));
  const cd = S.settings.countdown, next2 = sv.milestones.filter(m => m.date).slice(0, 2), mk = monthKey(T), thisM = sv.byMonth[mk] || 0;
  if (sv.left < 0) return card(cd.label, `<p>That was ${plural(-sv.left, 'day')} ago. Well done. You can set a new countdown any time.</p><button class="btn sm" data-act="edit-countdown" style="margin-top:12px">New countdown</button>`);
  return card(cd.label, `<div class="row nowrap" style="align-items:flex-end"><div class="grow"><div class="num" style="font-size:40px;line-height:1">${sv.left === 0 ? 'Today' : fmt(sv.left)}<span class="mute" style="font-size:16px;font-weight:600"> ${sv.left === 0 ? '' : sv.left === 1 ? 'day left' : 'days left'}</span></div><p class="mute sm" style="margin-top:4px">Until ${esc(niceDate(cd.date))}, ${esc(cd.date.slice(0, 4))} · ${sv.weeks.toFixed(1)} weeks</p></div><div class="num" style="font-size:28px;color:var(--blue)">${pct(sv.pc)}</div></div>
  <div style="margin-top:14px">${timeline(cd, sv, T)}</div>
  <div class="stats s4" style="margin-top:16px">${stat('Service days done', fmt(sv.served), sv.extra ? `incl. ${sv.extra} extra` : '')}${stat('Service days left', fmt(sv.futureDays), `${thisM} in ${monthName(mk).split(' ')[0]}`)}${stat('Blocks left', fmt(sv.blocks.length), (S.settings.longLabel || 'Long day').toLowerCase() + 's')}${stat('Next milestone', next2[0] ? `${next2[0].p}%` : 'Done', next2[0] ? shortDate(next2[0].date) + (next2[1] ? ` · ${next2[1].p}% ${shortDate(next2[1].date)}` : '') : '')}</div>
  ${sv.servicePc != null ? `<p class="note">By calendar, ${pct(sv.calendarPc)} of the time has passed. Tap for the month-by-month view.</p>` : `<p class="note"><button class="btn text sm" data-act="edit-countdown">Add your start date</button> to count service days.</p>`}`, { tap: 'countdown', icon: 'flag' });
}

function prioritiesCard(S, T) {
  const P = priorities(todayList()), light = day(T).light ?? isLong(T);
  const meta = t => `${areaChip(t.area || 'mind')}${t.priority === 'high' ? '<span class="chip warn">High</span>' : ''}${(t.space || 'personal') === 'work' ? `<span class="chip">${esc(S.settings.workName || 'Work')}</span>` : ''}${t.reminder && !t.done ? `<span>${icon('bell').replace('<svg class=""', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${esc(t.reminder)}</span>` : ''}${waited(t, T) ? `<span class="warn-t">Moved ${plural(waited(t, T), 'day')}</span>` : ''}`;
  const row = (t, tag = '') => `<div class="item ${t.done ? 'done' : ''}">${tick(t.done, `data-act="tick" data-id="${esc(t.id)}"`, `${t.done ? 'Done' : 'Mark done'}, ${t.title}`)}<div class="grow"><div class="t">${tag}${esc(t.title)}</div><div class="meta">${meta(t)}</div></div><button class="btn ghost icon-btn sm" data-act="task-menu" data-id="${esc(t.id)}" aria-label="Options for ${esc(t.title)}">${icon('more')}</button></div>`;
  const m = P.main, pick = P.open.filter(t => t !== m).length;
  const mainHtml = m ? `<section class="card main-task" aria-label="Main priority"><div class="row between"><span class="chip info">Main priority</span><span class="xs mute">${P.open.length ? plural(P.open.length, 'task') + ' open' : 'All done today'} · ${P.done.length} done</span></div><div class="row nowrap" style="margin-top:12px;align-items:flex-start">${tick(m.done, `data-act="tick" data-id="${esc(m.id)}" style="width:32px;height:32px;margin-top:2px"`, `${m.done ? 'Done' : 'Mark done'}, ${m.title}`)}<div class="grow"><div class="t" style="${m.done ? 'text-decoration:line-through;color:var(--ink-2)' : ''}">${esc(m.title)}</div>${m.description ? `<p class="sm mute" style="margin-top:4px">${esc(m.description.slice(0, 140))}</p>` : ''}<div class="meta" style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">${meta(m)}</div></div><button class="btn ghost icon-btn sm" data-act="task-menu" data-id="${esc(m.id)}" aria-label="Options for ${esc(m.title)}">${icon('more')}</button></div></section>`
    : `<section class="card main-task" aria-label="Main priority">${empty('target', 'What matters most today?', 'Pick one main thing. Everything else can wait.', `<div class="row" style="justify-content:center;gap:8px">${pick ? '<button class="btn pri sm" data-act="pick-rank" data-r="main">Pick from today\u2019s tasks</button>' : ''}<button class="btn ${pick ? '' : 'pri '}sm" data-act="add-main">New task</button></div>`)}</section>`;
  if (light) return mainHtml + (P.open.length > (m && !m.done ? 1 : 0) ? `<p class="mute sm" style="margin:8px 4px">Light day: ${plural(P.open.length - (m && !m.done ? 1 : 0), 'other task')} out of sight. <a href="#/plan/today">See them</a></p>` : '');
  const slots = [0, 1].map(i => P.second[i] ? row(P.second[i], `<span class="chip" style="margin-inline-end:6px">${i + 1}</span>`) : `<div class="item slot"><span class="slot-n" aria-hidden="true">${i + 1}</span><div class="grow mute sm">Secondary priority ${i + 1}</div>${P.rest.length ? `<button class="btn sm" data-act="pick-rank" data-r="second">Pick</button>` : ''}<button class="btn ghost sm" data-act="add-second">New</button></div>`).join('');
  const shown = P.rest.slice(0, 4), more = P.rest.length - shown.length;
  return mainHtml + card('Today\u2019s priorities', `<div class="list">${slots}</div>
    ${P.rest.length ? `<h4 class="sub-h">Also today · ${P.rest.length}</h4><div class="list">${shown.map(t => row(t)).join('')}</div>${more ? `<a class="btn text sm" href="#/plan/today">${plural(more, 'more task')}</a>` : ''}` : ''}
    ${P.done.filter(t => t !== m).length ? `<h4 class="sub-h">Completed · ${P.done.filter(t => t !== m).length}</h4><div class="list">${P.done.filter(t => t !== m).map(t => row(t)).join('')}</div>` : ''}
    <button class="btn ghost sm" data-act="add-task" style="margin-top:8px">${icon('plus')} Add a task</button>`, { icon: 'list', sub: `${P.done.length} of ${P.open.length + P.done.length} done`, action: '<a class="btn ghost sm" href="#/plan/today">Plan</a>' });
}

function tilesRow(S, T) {
  const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm), d = day(T), plan = planFor(T), yd = day(addDays(T, -1));
  return `<div class="tiles t5" style="margin:16px 0">${tile('Money left', fmt(ml.value), ml.kind === 'actual' ? `Expected ${fmt(mm.expected)}` : 'Expected · report it', { open: 'money', icon: 'money', color: 'var(--money)' })}${(() => { if (!programOn(S)) return tile('Workout', 'Off', 'Until cleared', { open: 'workout', icon: 'body', color: 'var(--body)' }); const nx = upcoming(S, T, 1, isLong)[0]; return trainedOn(S, T) ? tile('Workout', 'Done', 'Today', { open: 'workout', icon: 'body', color: 'var(--body)' }) : nx?.date === T ? tile('Workout', esc(SESSIONS[nx.key].name), 'Today', { open: 'workout', icon: 'body', color: 'var(--body)' }) : tile('Workout', 'Rest day', nx ? `Next ${esc(shortDate(nx.date))}` : '', { open: 'workout', icon: 'body', color: 'var(--body)' }); })()}${tile('Water', `${d.water || 0}<span class="mute" style="font-size:14px"> / ${S.settings.waterGoal || 8}</span>`, 'glasses', { open: 'water', icon: 'drop', color: 'var(--sky)' })}${tile('Steps yesterday', yd.steps != null ? fmt(yd.steps) : '–', yd.steps != null ? (yd.steps >= 8000 ? 'Goal reached' : 'Goal 8,000') : 'Not entered', { open: 'watch', icon: 'steps', color: 'var(--blue)' })}${tile('Sleep', d.sleep != null ? `${d.sleep} h` : '–', d.sleep != null ? 'last night' : 'Not entered', { open: 'sleep', icon: 'moon', color: 'var(--mind)' })}</div>`;
}

function insightsCard(S, T) {
  const r = insights(S, T, S.ui?.dismissed || []);
  if (!r.enough) return card('Insights', empty('spark', 'Not enough data yet', `Insights start after a week of use. You have ${plural(r.daysLogged, 'day')} so far.`), { icon: 'spark', area: 'mind' });
  if (!r.items.length) return card('Insights', `<p class="mute sm">Nothing stands out right now. Insights appear when your data shows a clear pattern.</p>`, { icon: 'spark', area: 'mind' });
  return card('Insights', `<div class="list">${r.items.map(x => `<div class="item" style="align-items:flex-start"><span class="chip ${x.area}" style="padding:6px;margin-top:2px">${icon(x.area === 'money' ? 'money' : x.area === 'body' ? 'body' : x.area === 'career' ? 'brief' : 'spark').replace('<svg class=""', '<svg style="width:16px;height:16px"')}</span><div class="grow"><div class="t">${esc(x.title)}</div><div class="sm mute" style="margin-top:2px">${esc(x.detail)}</div><div class="xs mute" style="margin-top:4px">Based on: ${esc(x.basis)}</div></div><button class="btn ghost icon-btn sm" data-act="dismiss-insight" data-id="${esc(x.id)}" aria-label="Dismiss this insight">${icon('x')}</button></div>`).join('')}</div>`, { icon: 'spark', area: 'mind', sub: `${r.items.length} of ${r.total}` });
}

/** Today's ideas (six, or three on a long day), fixed once shown. A new list is built only for "Different ideas" or a new day. */
function ideaList(S, T) {
  const d = day(T), seed = d.sugSeed || 0;
  if (d.sug && d.sug.seed === seed && d.sug.items?.length) return d.sug.items;
  const items = buildSuggestions(S, T, { long: isLong(T), seed, exclude: d.sugSeen || [] });
  queueMicrotask(() => putDay(T, x => { if (!x.sug || x.sug.seed !== seed) { x.sug = { seed, items }; x.sugSeen = [...new Set([...(x.sugSeen || []), ...items.map(i => i.title)])].slice(-60); } }));
  return items;
}
function ideasCard(S, T) {
  const d = day(T); if (d.sugClosed) return `<p class="mute sm" style="margin:8px 4px">Ideas are hidden for today. <button class="btn text sm" data-act="ideas-show">Show them</button></p>`;
  const ids = ideaList(S, T), left = ids.filter(x => !x.state).length;
  return card('Ideas for today', `<p class="mute sm" style="margin-top:-6px">${isLong(T) ? 'A long day, so just three lighter ones.' : 'Built from your day, goals and the last two weeks. Only what you add goes on your list.'}</p><div class="list" style="margin-top:6px">${ids.map((x, i) => x.state === 'hidden' ? '' : `<div class="item ${x.state === 'added' ? 'done' : ''}"><span class="dot" style="background:var(--${x.area})"></span><div class="grow"><div class="t">${esc(x.title)}</div><div class="meta">${esc(x.why)}${x.kind === 'task' ? ' · already on your list' : ''}</div></div>${x.state === 'added' ? `<span class="chip ok">Added</span><button class="btn ghost sm" data-act="idea-undo" data-i="${i}">Undo</button>` : `<button class="btn sm" data-act="idea-add" data-i="${i}">${x.kind === 'task' ? 'Do today' : 'Add'}</button><button class="btn ghost sm" data-act="idea-hide" data-i="${i}" aria-label="Not today: ${esc(x.title)}">Not today</button>`}</div>`).join('')}${left ? '' : '<p class="mute sm">That\u2019s all of today\u2019s ideas. Ask for different ones any time.</p>'}</div>`, { icon: 'spark', area: 'career', action: `<button class="btn ghost sm" data-act="ideas-more">Different ideas</button><button class="btn ghost sm" data-act="ideas-hide">Hide</button>` });
}

function summaryCard(S, T) {
  const d = day(T); if (!d.checked) return '';
  const s = daySummary(S, T, todayList());
  return card('Today\u2019s summary', `<div class="row nowrap" style="gap:16px">${ring(s.pc, 84, { w: 8, color: 'var(--body)', label: `Day ${Math.round(s.pc * 100)}% complete`, center: `<b class="num" style="font-size:20px">${Math.round(s.pc * 100)}%</b>` })}<div class="grow"><p class="sm"><b>${esc(summaryLine(s))}</b></p><p class="sm mute" style="margin-top:4px">+${fmt(s.xpTotal)} XP · ${s.tasksDone} of ${s.tasksTotal} tasks · ${s.prayers} of 5 prayers · ${s.habits.kept} of ${s.habits.of} habits</p>${s.improve ? `<p class="sm" style="margin-top:6px">Tomorrow: ${esc(s.improve)}</p>` : ''}</div></div>`, { tap: 'summary', icon: 'check', area: 'body' });
}

function prayersCard(S, T) {
  const p = prayerTimes(S.settings.city, T), d = day(T), m = minsNow(), nx = PRAYERS.find(k => p[k] > m);
  return card('Prayer times', `<div class="prayers">${PRAYERS.map(k => `<button data-act="pray" data-k="${k}" aria-pressed="${(d.prayers || []).includes(k)}" class="${k === nx ? 'next' : ''}" aria-label="${k} at ${hm(p[k])}${(d.prayers || []).includes(k) ? ', prayed' : ''}${k === nx ? ', next' : ''}"><span>${k}</span><b>${hm(p[k]).replace(' ', '\u00a0')}</b></button>`).join('')}</div><p class="note">${esc(S.settings.city)} · Cairo time. Tap a prayer once you've prayed it. Calculated times can differ from your mosque by a few minutes.</p>`, { tap: 'prayers', icon: 'pray', area: 'faith', sub: `${(d.prayers || []).length} of 5` });
}

function waterCard(S, T) { const d = day(T), g = S.settings.waterGoal || 8; return card('Water', `<div class="drops">${Array.from({ length: g }, (_, i) => `<button data-act="water" data-n="${i + 1}" aria-pressed="${(d.water || 0) > i}" aria-label="${i + 1} glass${i ? 'es' : ''}"></button>`).join('')}</div>`, { tap: 'water', icon: 'drop', sub: `${d.water || 0} of ${g}` }); }



function banners(S, T) {
  const d = day(T), m = minsNow(), yd = day(addDays(T, -1)); let h = '';
  if (yd.improve && !d.improveSeen) h += banner('spark', 'Your plan from last night', yd.improve, '<button class="btn sm" data-act="improve-ok">Got it</button>', 'ok');
  for (const t of activeReminders(S, T)) h += banner('bell', `Reminder: ${t.title}`, `Set for ${t.reminder} today.`, `<button class="btn pri sm" data-act="tick" data-id="${esc(t.id)}">Done</button><button class="btn sm" data-act="rem-snooze" data-id="${esc(t.id)}">In 30 min</button><button class="btn ghost sm" data-act="rem-hide" data-id="${esc(t.id)}">Hide</button>`);
  if (!d.morningChecked) h += banner('today', 'Morning check-in', 'Last night’s sleep and yesterday’s steps.', '<button class="btn pri sm" data-act="morning-checkin">Start</button>');
  if (m >= 18 * 60 && !d.checked) h += banner('moon', 'Your evening check-in is open', 'Review today’s tasks, money, habits, prayers and water.', '<button class="btn pri sm" data-act="checkin">Start</button>');
  if (dow(T) === 5 && !S.weeks?.[wellbeingWeek(T)]?.wellbeing?.savedAt) h += banner('heart', 'Weekly wellbeing check-in', 'A short, optional reflection on sleep, energy and recovery.', '<button class="btn sm" data-act="weekly-wellbeing">Open</button>');
  if (dow(T) === 5 && m >= 16 * 60 && !d.review) h += banner('calendar', 'Friday check-in', 'Look back, then pick next week\u2019s three priorities. About 10 minutes.', '<button class="btn pri sm" data-act="review">Start</button>');
  return h;
}

const askEntry = () => typeof document !== 'undefined' && document.body?.dataset?.mode === 'account' ? '' : `<a class="btn ghost" href="#/intel" data-v3="entry">${icon('spark')} Ask Level 27 <span class="chip info">V3 preview</span></a>`;
export function render(S) {
  const T = today();
  const b = banners(S, T), ask = askEntry();
  return `${ask ? `<div class="row" style="margin-top:16px;justify-content:flex-end">${ask}</div>` : ''}${b ? `<div class="banners" style="margin-top:16px">${b}</div>` : ''}<div class="grid" style="margin-top:16px">${heroCard(S, T)}<div>${summaryCard(S, T)}${countdownCard(S, T)}</div></div>
  <div class="grid"><div>${prioritiesCard(S, T)}</div><div>${insightsCard(S, T)}</div></div>
  ${tilesRow(S, T)}
  <div class="grid"><div>${ideasCard(S, T)}</div><div>${prayersCard(S, T)}${waterCard(S, T)}</div><div class="span">${podCard(S, T)}</div></div>
  <div class="row no-print" style="margin:16px 0 8px"><button class="btn" data-act="paper">${icon('print')} Print today's paper</button><button class="btn ghost" data-act="breathe">${icon('wind')} Breathe for 2 minutes</button><button class="btn ghost" data-act="morning-checkin">${icon('today')} ${day(T).morningChecked ? 'Edit morning check-in' : 'Morning check-in'}</button><button class="btn ghost" data-act="checkin">${icon('moon')} ${day(T).checked ? 'Edit evening check-in' : 'Evening check-in'}</button>${dow(T) === 5 && !day(T).review ? '<button class="btn ghost" data-act="review">' + icon('calendar') + ' Friday check-in</button>' : ''}</div>`;
}

// Pod log, kept from Phase 4: a neutral counter with no XP, badges or streaks (restored after it was left out of the V2 beta).
function podCard(S, T) {
  const by = podByDay(S.days), r = podReadings(S.days), prev = r.filter(x => x.date < T).at(-1), d = day(T), w = lastN(7, T).map(x => by[x] ?? null), have = w.filter(v => v != null), avg7 = have.length ? Math.round(have.reduce((a, b) => a + b, 0) / have.length) : null;
  return card('Pod log', `<p class="mute sm" style="margin-top:-6px">Type the number your pod shows, once a day. ${prev ? `Last reading ${fmt(prev.pod)} on ${esc(shortDate(prev.date))}.` : 'The first reading starts the count.'}</p><form class="row nowrap" data-form="pod" style="margin-top:10px"><label class="sr" for="podv">Number on the pod</label><input class="input" id="podv" name="v" inputmode="numeric" placeholder="${prev ? fmt(prev.pod) : 'Number on the pod'}" value="${d.pod ?? ''}"><button class="btn pri">Save</button></form>${have.length ? `<div style="margin-top:12px">${bars(w, lastN(7, T).map(x => DOW3[dow(x)]), { h: 90, label: 'Puffs a day, last 7 days', color: 'var(--sky)' })}</div><p class="sm" style="margin-top:6px">${avg7 != null ? `About ${fmt(avg7)} puffs a day over the days you logged this week.` : ''}</p>` : ''}`, { tap: 'pod', icon: 'pod', sub: by[T] != null ? `${fmt(by[T])} today` : '' });
}

export function bind(root) {
  root.querySelector('[data-form=pod]')?.addEventListener('submit', e => { e.preventDefault(); const v = e.target.v.value.trim(); if (v === '' || !(+v >= 0)) { toast('Type the number shown on your pod.'); return; } putDay(today(), d => { d.pod = Math.round(+v); }); toast('Saved'); });
}

export const actions = {
  light: () => { const T = today(); const cur = day(T).light ?? isLong(T); putDay(T, d => { d.light = !cur; }); },
  tick: el => toggleTask(el.dataset.id),
  'add-main': () => taskForm({ main: true }), 'add-second': () => taskForm({ second: true }), 'add-task': () => taskForm({}),
  'pick-rank': el => { const r = el.dataset.r, T = today(), P = priorities(todayList()), list = (r === 'main' ? P.open : P.rest).filter(t => t !== P.main || r !== 'main');
    openSheet({ title: r === 'main' ? 'Pick the main priority' : 'Pick a secondary priority', body: `<div class="list">${list.map(t => `<button class="item t-btn" data-pick="${esc(t.id)}" style="width:100%;text-align:start"><span class="dot" style="background:var(--${t.area || 'mind'})"></span><span class="grow t">${esc(t.title)}</span>${t.second ? '<span class="chip">Secondary</span>' : ''}</button>`).join('') || '<p class="mute sm">No other open tasks today.</p>'}</div>`, init: s2 => s2.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { setRank(b.dataset.pick, r, T); closeSheet(true); toast(r === 'main' ? 'Main priority set' : 'Secondary priority set'); }) }); },
  'task-menu': el => { const t = state().tasks[el.dataset.id]; if (!t) return; const id = el.dataset.id;
    openSheet({ title: t.title, body: `<div class="col">${!t.main ? '<button class="btn block" data-m="main">Make it the main priority</button>' : ''}${!t.second ? '<button class="btn block" data-m="second">Make it a secondary priority</button>' : ''}${t.main || t.second ? '<button class="btn block" data-m="none">Remove from priorities</button>' : ''}<button class="btn block" data-m="tomorrow">Move to tomorrow</button><button class="btn block" data-m="edit">Edit all details</button><button class="btn ghost block" data-m="drop">Let it go</button></div><p class="note">Changing priorities never deletes a task. Letting a task go keeps it in your history.</p>`, init: el2 => {
      const T = today(), act = { main: () => setRank(id, 'main', T), second: () => setRank(id, 'second', T), none: () => setRank(id, '', T),
        tomorrow: () => { const was = state().tasks[id].date; update(st => { Object.assign(st.tasks[id], { date: addDays(T, 1), main: false, second: false }); }); toast('Moved to tomorrow', { label: 'Undo', run: () => update(st => { st.tasks[id].date = was; }) }); },
        edit: () => taskForm({ id }),
        drop: () => { update(st => { Object.assign(st.tasks[id], { dropped: true, status: 'dropped', main: false, second: false }); xpAdd(st.days[T] ||= newDay(T), 'mind', 2); }); toast('Let go', { label: 'Undo', run: () => update(st => { Object.assign(st.tasks[id], { dropped: false, status: 'open' }); xpAdd(st.days[T] ||= newDay(T), 'mind', -2); }) }); } };
      el2.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); closeSheet(true); act[b.dataset.m](); }));
    } }); },
  'dismiss-insight': el => { update(st => { st.ui.dismissed = [...(st.ui.dismissed || []).filter(d => d.week === isoWeek(today())), { id: el.dataset.id, week: isoWeek(today()) }]; }); toast('Hidden for this week'); },
  'idea-add': el => { const T = today(), i = +el.dataset.i, x = day(T).sug?.items?.[i]; if (!x || x.state) return;
    let made = null; if (x.kind === 'task' && state().tasks[x.taskId]) setRank(x.taskId, state().tasks[x.taskId].main ? 'main' : 'second', T); else made = newTask({ title: x.title, area: x.area });
    putDay(T, d => { d.sug.items[i] = { ...d.sug.items[i], state: 'added', made }; }); toast(x.kind === 'task' ? 'Made a priority for today' : 'Added to today'); },
  'idea-undo': el => { const T = today(), i = +el.dataset.i, x = day(T).sug?.items?.[i]; if (!x) return;
    if (x.made && state().tasks[x.made] && !state().tasks[x.made].done) update(st => { Object.assign(st.tasks[x.made], { dropped: true, status: 'dropped', main: false, second: false }); });
    if (x.kind === 'task' && state().tasks[x.taskId]) setRank(x.taskId, '', T);
    putDay(T, d => { d.sug.items[i] = { ...d.sug.items[i], state: '', made: null }; }); },
  'idea-hide': el => { const T = today(), i = +el.dataset.i; putDay(T, d => { if (d.sug?.items?.[i]) d.sug.items[i] = { ...d.sug.items[i], state: 'hidden' }; }); toast('Not today', { label: 'Undo', run: () => putDay(T, d => { d.sug.items[i].state = ''; }) }); },
  'ideas-more': () => putDay(today(), d => { d.sugSeed = (d.sugSeed || 0) + 1; }), 'ideas-hide': () => putDay(today(), d => { d.sugClosed = true; }), 'ideas-show': () => putDay(today(), d => { d.sugClosed = false; }),
  'rem-snooze': el => { const id = el.dataset.id, m = Math.min(23 * 60 + 59, minsNow() + 30); update(st => { Object.assign(st.tasks[id], { reminder: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, reminded: null }); }); toast('Reminding you again in 30 minutes'); },
  'improve-ok': () => putDay(today(), d => { d.improveSeen = true; }),
  'rem-hide': el => update(st => { st.tasks[el.dataset.id].remHidden = today(); }),
  pray: el => { const k = el.dataset.k; putDay(today(), d => { d.prayers ||= []; if (d.prayers.includes(k)) { d.prayers = d.prayers.filter(x => x !== k); xpAdd(d, 'faith', -4); } else { d.prayers.push(k); xpAdd(d, 'faith', 4); } }); },
  water: el => { const n = +el.dataset.n; putDay(today(), d => { const old = d.water || 0, nw = old === n ? n - 1 : n; d.water = nw; xpAdd(d, 'body', nw - old); }); },
  'weekly-wellbeing': () => openWeeklyWellbeing(), 'morning-checkin': () => openMorningCheckin(), checkin: () => openCheckin(), review: () => openReview(), breathe: () => openBreath(false), paper: () => printPaper(today()),
  'edit-countdown': () => import('../flows/settings.js').then(m => m.countdownSheet()),
};

// Detail pages, opened by tapping a card.
export const open = {
  pod: () => { const S = state(), by = podByDay(S.days), r = podReadings(S.days), d30 = lastN(30), v = d30.map(x => by[x] ?? null), have = v.filter(x => x != null);
    openSheet({ title: 'Pod log', wide: true, body: `<div class="stats s3">${stat('Today', by[today()] != null ? fmt(by[today()]) : '–', 'puffs')}${stat('A day', have.length ? fmt(have.reduce((a, b) => a + b, 0) / have.length) : '–', `over ${plural(have.length, 'logged day')}`)}${stat('Pod shows', r.length ? fmt(r.at(-1).pod) : '–', 'last reading')}</div><h3 style="margin:20px 0 8px">Puffs a day, last 30 days</h3>${have.length ? bars(v, d30.map(shortDate), { label: 'Puffs a day, last 30 days', color: 'var(--sky)' }) : '<p class="mute sm">Log two readings to see puffs a day.</p>'}<h3 style="margin:20px 0 8px">Readings</h3>${r.slice(-10).reverse().map(x => kv(niceDate(x.date), `${fmt(x.pod)}${by[x.date] != null ? ` <span class="mute xs">(${fmt(by[x.date])})</span>` : ''}`)).join('') || '<p class="mute sm">No readings yet.</p>'}<p class="note">This log only counts. It gives no points or badges.</p>` }); },
  countdown: () => { const S = state(), T = today(), sv = service(S.settings.countdown, S.settings.longDays || [], T); if (!sv) return; const cd = S.settings.countdown;
    const months = Object.entries(sv.byMonth);
    openSheet({ title: cd.label, wide: true, body: `<div class="stats s3">${stat('Days left', fmt(sv.left), `until ${shortDate(cd.date)}`)}${stat('Weeks left', sv.weeks.toFixed(1))}${stat('Done', pct(sv.pc), sv.servicePc != null ? 'of service days' : 'of the calendar')}${stat('Service days done', fmt(sv.served), `${sv.usual} usual + ${sv.extra} extra`)}${stat('Service days left', fmt(sv.futureDays))}${stat('Blocks left', fmt(sv.blocks.length))}</div>
      <h3 style="margin:20px 0 8px">Timeline</h3><div class="timeline">${cd.from ? `<div class="tl done"><b>Started</b><div class="sm mute">${esc(niceDate(cd.from))}, ${cd.from.slice(0, 4)}</div></div>` : ''}${(cd.extra || []).map(e => `<div class="tl done"><b>Extra time</b><div class="sm mute">${esc(shortDate(e.from))} to ${esc(shortDate(e.to))}, every day but Friday</div></div>`).join('')}<div class="tl now"><b>Today · ${pct(sv.pc)}</b><div class="sm mute">${esc(niceDate(T))}</div></div>${sv.milestones.filter(m => m.date).map(m => `<div class="tl"><b>${m.p}% done</b><div class="sm mute">${esc(niceDate(m.date))}</div></div>`).join('')}<div class="tl"><b>Last day</b><div class="sm mute">${esc(niceDate(cd.date))}, ${cd.date.slice(0, 4)}</div></div></div>
      <h3 style="margin:20px 0 8px">Service days left each month</h3>${months.length ? bars(months.map(m => m[1]), months.map(m => monthName(m[0]).slice(0, 3)), { label: 'Service days left each month', h: 120 }) : '<p class="mute sm">None left.</p>'}
      <h3 style="margin:20px 0 8px">Next blocks</h3>${sv.blocks.slice(0, 6).map((b, i) => kv(i === 0 && b[0] === T ? 'Now' : `Block ${i + 1}`, `${esc(shortDate(b[0]))}${b[1] !== b[0] ? ' to ' + esc(shortDate(b[1])) : ''}`)).join('') || '<p class="mute sm">No blocks left.</p>'}`,
      foot: '<button class="btn block" data-act="edit-countdown">Edit dates</button>', init: el => el.querySelector('[data-act=edit-countdown]').addEventListener('click', e => { e.stopPropagation(); import('../flows/settings.js').then(m => m.countdownSheet()); }) }); },
  tasks: () => { location.hash = '#/plan/today'; },
  summary: () => import('../flows/checkin.js').then(m => m.openSummary(today())),
  money: () => { location.hash = '#/money'; }, workout: () => { location.hash = '#/body'; },
  water: () => { const S = state(), d14 = lastN(14), v = d14.map(x => S.days[x]?.water ?? null), g = S.settings.waterGoal || 8, full = v.filter(x => x >= g).length; openSheet({ title: 'Water', body: `<div class="stats s3">${stat('Today', `${day(today()).water || 0} / ${g}`)}${stat('A day', (v.filter(x => x != null).reduce((a, b) => a + b, 0) / Math.max(1, v.filter(x => x != null).length)).toFixed(1), 'last 14 days')}${stat('All glasses', full, 'of the last 14 days')}</div><h3 style="margin:20px 0 8px">Glasses a day</h3>${bars(v, d14.map(shortDate), { goal: g, goalLabel: 'Goal', label: 'Glasses of water a day, last 14 days', colorOf: x => x >= g ? 'var(--body)' : 'var(--sky)' })}` }); },
  watch: () => { location.hash = '#/body/watch'; }, sleep: () => { location.hash = '#/body/sleep'; },
  prayers: () => { const S = state(), d30 = lastN(30), cnt = PRAYERS.map(k => d30.filter(x => (S.days[x]?.prayers || []).includes(k)).length), all5 = d30.filter(x => (S.days[x]?.prayers || []).length >= 5).length, d7 = lastN(7);
    openSheet({ title: 'Prayers', wide: true, body: `<div class="stats s3">${stat('All five', all5, 'days in the last 30')}${stat('Marked', cnt.reduce((a, b) => a + b, 0), 'prayers, last 30 days')}${stat('Today', `${(day(today()).prayers || []).length} of 5`)}</div><h3 style="margin:20px 0 8px">Last 7 days</h3><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th></th>${PRAYERS.map(k => `<th class="xs mute" style="padding:6px">${k.slice(0, 3)}</th>`).join('')}</tr>${d7.map(x => `<tr><td class="xs" style="padding:6px 4px;white-space:nowrap">${DOW3[dow(x)]} ${esc(shortDate(x))}</td>${PRAYERS.map(k => `<td style="text-align:center">${(S.days[x]?.prayers || []).includes(k) ? '<span style="color:var(--faith)" aria-label="prayed">●</span>' : '<span class="mute" aria-label="not marked">·</span>'}</td>`).join('')}</tr>`).join('')}</table></div><h3 style="margin:20px 0 8px">Each prayer, last 30 days</h3>${bars(cnt, PRAYERS, { h: 110, color: 'var(--faith)', label: 'Days each prayer was marked, last 30 days' })}` }); },
};
