// The Friday check-in: look back at the week, sort the Inbox, plan next week. Finishing grows the olive tree by one branch.
import { state, update } from '../core/store.js';
import { today, addDays, shortDate, niceDate, isoWeek, monthKey } from '../core/time.js';
import { fmt, egp, plural, pct } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { bars } from '../ui/charts.js';
import { totals, keptWeeks, treeStage, AREAS } from '../calc/xp.js';
import { monthMoney, moneyLeft } from '../calc/money.js';
import { day, putDay, xpAdd, tasks, newTask, weekDates } from '../screens/shared.js';
const STEPS = ['Look back', 'Wins', 'Inbox', 'Next week', 'Money', 'Career'];
export function weekSummary(S, T) {
  const ds = weekDates(T), D = ds.map(x => S.days[x] || {}), doneT = tasks().filter(t => t.done && ds.includes(t.doneDate));
  const xp = Object.fromEntries(Object.keys(AREAS).map(k => [k, D.reduce((a, d) => a + (d.xp?.[k] || 0), 0)]));
  return { ds, doneT: doneT.length, moved: tasks().filter(t => !t.done && t.first && t.first < ds[0] && t.date && t.date <= T).length, prayers: D.reduce((a, d) => a + (d.prayers || []).length, 0), workouts: D.filter(d => d.workout?.done).length, water: D.reduce((a, d) => a + (d.water || 0), 0), spent: D.reduce((a, d) => a + (d.spends || []).reduce((b, x) => b + x.a, 0), 0), checks: D.filter(d => d.checked).length, xp, xpTotal: Object.values(xp).reduce((a, b) => a + b, 0), sleep: D.filter(d => d.sleep != null).map(d => d.sleep) };
}
export function openReview() {
  let i = 0; const draft = { wins: '', lesson: '', focus: ['', '', ''] };
  const el = openSheet({ title: 'Friday check-in', wide: true, body: '<div id="rv"></div>', foot: '<button class="btn ghost" id="rv-back">Back</button><button class="btn pri grow" id="rv-next">Next</button>' });
  const box = el.querySelector('#rv'), back = el.querySelector('#rv-back'), next = el.querySelector('#rv-next');
  back.onclick = () => { if (i > 0) { keep(); i--; draw(); } };
  next.onclick = () => { if (i === STEPS.length) { closeSheet(); return; } keep(); if (i === STEPS.length - 1) finish(); i++; draw(); };
  function keep() { const q = s => box.querySelector(s); if (i === 1) { draft.wins = q('#rv-w').value.trim(); draft.lesson = q('#rv-l').value.trim(); } if (i === 3) draft.focus = [0, 1, 2].map(k => q('#rv-f' + k).value.trim()); }
  function finish() { const T = today(); putDay(T, d => { d.weekNote = { wins: draft.wins, lesson: draft.lesson, focus: draft.focus.filter(Boolean) }; if (!d.review) { d.review = true; xpAdd(d, 'mind', 50); } });
    const mon = addDays(T, 1); draft.focus.filter(Boolean).forEach((f, k) => newTask({ title: f, date: addDays(mon, k), area: 'mind' })); }
  function draw() {
    const S = state(), T = today(), w = weekSummary(S, T);
    back.disabled = i === 0; back.hidden = i === STEPS.length; next.textContent = i === STEPS.length ? 'Close' : i === STEPS.length - 1 ? 'Finish' : 'Next';
    let h = `<ol class="steps">${STEPS.map((s, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}">${esc(s)}</li>`).join('')}</ol>`;
    if (i === 0) h += `<h3>This week, ${esc(shortDate(w.ds[0]))} to ${esc(shortDate(T))}</h3><div class="stats s4" style="margin-top:10px">${[['Tasks done', w.doneT], ['Prayers', `${w.prayers} of 35`], ['Workouts', w.workouts], ['Spent', egp(w.spent)], ['Water', `${w.water} glasses`], ['Evening checks', `${w.checks} of 7`], ['XP this week', fmt(w.xpTotal)], ['Sleep', w.sleep.length ? (w.sleep.reduce((a, b) => a + b, 0) / w.sleep.length).toFixed(1) + ' h' : '–']].map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v" style="font-size:20px">${v}</span></div>`).join('')}</div><h3 style="margin:16px 0 6px">XP by day</h3>${bars(w.ds.map(x => Object.values(S.days[x]?.xp || {}).reduce((a, b) => a + b, 0)), w.ds.map(x => shortDate(x)), { h: 110, label: 'XP each day this week' })}`;
    if (i === 1) h += `<h3>What went well?</h3><textarea class="input" id="rv-w" rows="3" maxlength="500" placeholder="One or two things you're glad about">${esc(draft.wins)}</textarea><h3 style="margin-top:14px">What would you change?</h3><textarea class="input" id="rv-l" rows="2" maxlength="500">${esc(draft.lesson)}</textarea>`;
    if (i === 2) { const inbox = tasks().filter(t => !t.date && !t.done && !t.dropped); h += `<h3>Your Inbox</h3><p class="mute sm">Give each idea a day, or let it go. Both give 2 Mind XP.</p><div class="list">${inbox.map(t => `<div class="item"><div class="grow t">${esc(t.title)}</div><button class="btn sm" data-plan="${esc(t.id)}">Next week</button><button class="btn ghost sm" data-drop="${esc(t.id)}">Let go</button></div>`).join('') || '<p class="mute sm">Your Inbox is empty.</p>'}</div>`; }
    if (i === 3) h += `<h3>Next week's three focus points</h3><p class="mute sm">They become tasks for Saturday, Sunday and Monday. Leave any empty.</p>${[0, 1, 2].map(k => `<input class="input" id="rv-f${k}" maxlength="140" value="${esc(draft.focus[k])}" placeholder="Focus ${k + 1}" aria-label="Focus ${k + 1}" style="margin-top:8px">`).join('')}`;
    if (i === 4) { const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm); h += `<h3>Money check</h3>${[['Money left', `${egp(ml.value)} <span class="mute xs">${ml.kind === 'actual' ? 'reported' : 'expected'}</span>`], ['Expected', egp(mm.expected)], ['Spent this week', egp(w.spent)], ['Payments not settled', mm.unpaid.length ? `${egp(mm.owed)} · ${plural(mm.unpaid.length, 'payment')}` : 'None']].map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('')}<p class="note">If Money left looks wrong, report the real figure on the Money page.</p>`; }
    if (i === 5) { const c = Object.values(S.career).find(x => x.week === isoWeek(T)); h += `<h3>This week's career step</h3>${c ? `<div class="item ${c.done ? 'done' : ''}"><div class="grow t">${esc(c.step)}</div>${c.done ? '<span class="chip ok">Done</span>' : '<a class="btn sm" href="#/you/career">Open</a>'}</div>` : '<p class="mute sm">No step set this week.</p>'}<p class="note">Next week's step is picked from your career path on Saturday.</p>`; }
    if (i === 6) { const n = keptWeeks(S.days).length; h += `<div class="empty" style="padding-top:8px"><div class="ic" style="color:var(--body-ink)">${icon('tree')}</div><h4>Week planned</h4><p class="sm">+50 Mind. Your olive tree has ${plural(n, 'kept week')}: ${esc(treeStage(n))}.</p></div>`; }
    box.innerHTML = h;
    box.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => { const id = b.dataset.plan; update(st => { st.tasks[id].date = addDays(T, 1); st.tasks[id].first = addDays(T, 1); const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, 'mind', 2); }); draw(); });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { const id = b.dataset.drop; update(st => { st.tasks[id].dropped = true; st.tasks[id].status = 'dropped'; const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, 'mind', 2); }); draw(); });
  }
  draw();
}
