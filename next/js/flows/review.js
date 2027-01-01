// The Friday check-in, improved: look back at the week, see which priorities got done, sort what's unfinished,
// review the two habits and the money, set next week's career step and three priorities, then one reflection.
// Finishing grows the olive tree by one branch. Each step keeps what you typed if you go back.
import { state, update } from '../core/store.js';
import { today, addDays, shortDate, niceDate, isoWeek, monthKey, dow, DOW3 } from '../core/time.js';
import { fmt, egp, plural, pct } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { bars } from '../ui/charts.js';
import { bar } from '../ui/components.js';
import { keptWeeks, treeStage, AREAS } from '../calc/xp.js';
import { monthMoney, moneyLeft, CATS } from '../calc/money.js';
import { isOpen } from '../calc/plan.js';
import { trainedOn } from '../calc/training.js';
import { day, putDay, xpAdd, tasks, newTask, weekDates, newDay } from '../screens/shared.js';
export const STEPS = ['Look back', 'Priorities', 'Unfinished', 'Habits', 'Money', 'Career', 'Next week', 'Reflect'];
/** Weeks run Saturday to Friday. The Saturday a date's week starts on. */
export const weekStart = x => addDays(x, -((dow(x) + 1) % 7));
export function weekSummary(S, T) {
  const ds = weekDates(T), D = ds.map(x => S.days[x] || {}), all = tasks(), doneT = all.filter(t => t.done && ds.includes(t.doneDate));
  const xp = Object.fromEntries(Object.keys(AREAS).map(k => [k, D.reduce((a, d) => a + (d.xp?.[k] || 0), 0)]));
  const spends = D.flatMap(d => d.spends || []), byCat = CATS.map(c => [c[1], spends.filter(x => x.c === c[0]).reduce((a, x) => a + x.a, 0)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  return { ds, doneT: doneT.length, donePrio: doneT.filter(t => t.main || t.second || t.wasPrio), moved: all.filter(t => isOpen(t) && t.first && t.first < ds[0] && t.date && t.date <= T).length, prayers: D.reduce((a, d) => a + (d.prayers || []).length, 0), workouts: ds.filter(x => trainedOn(S, x)).length, water: D.reduce((a, d) => a + (d.water || 0), 0), spent: spends.reduce((a, x) => a + x.a, 0), byCat, checks: D.filter(d => d.checked).length, xp, xpTotal: Object.values(xp).reduce((a, b) => a + b, 0), sleep: D.filter(d => d.sleep != null).map(d => d.sleep) };
}
export function openReview() {
  let i = 0; const T = today(), S0 = state(), nextSat = addDays(weekStart(T), 7), nextWk = isoWeek(addDays(nextSat, 2));
  const old = S0.weeks?.[nextSat] || {}, oldStep = Object.values(S0.career || {}).find(c => c.week === nextWk);
  const draft = { wins: '', lesson: '', focus: [0, 1, 2].map(k => old.priorities?.[k] || ''), added: false, step: oldStep?.step || '' };
  const el = openSheet({ title: 'Friday check-in', wide: true, body: '<div id="rv"></div>', foot: '<button class="btn ghost" id="rv-back">Back</button><button class="btn pri grow" id="rv-next">Next</button>' });
  const box = el.querySelector('#rv'), back = el.querySelector('#rv-back'), next = el.querySelector('#rv-next');
  back.onclick = () => { if (i > 0) { keep(); i--; draw(); } };
  next.onclick = () => { if (i === STEPS.length) { closeSheet(); return; } keep(); if (i === STEPS.length - 1) finish(); i++; draw(); };
  function keep() { const q = s => box.querySelector(s); if (i === 5 && q('#rv-step')) draft.step = q('#rv-step').value.trim(); if (i === 6) { draft.focus = [0, 1, 2].map(k => q('#rv-f' + k).value.trim()); } if (i === 7) { draft.wins = q('#rv-w').value.trim(); draft.lesson = q('#rv-l').value.trim(); } }
  function finish() {
    const focus = draft.focus.filter(Boolean);
    update(st => { st.weeks ||= {}; st.weeks[nextSat] = { ...(st.weeks[nextSat] || {}), start: nextSat, priorities: focus, setOn: T };
      if (draft.step) { const k = Object.entries(st.career || {}).find(([, c]) => c.week === nextWk)?.[0] || 'c-' + nextWk; st.career[k] = { ...(st.career[k] || {}), week: nextWk, step: draft.step, done: st.career[k]?.done || false }; } });
    putDay(T, d => { d.weekNote = { wins: draft.wins, lesson: draft.lesson, focus }; if (!d.review) { d.review = true; xpAdd(d, 'mind', 50); } });
  }
  function draw() {
    const S = state(), w = weekSummary(S, T), n = STEPS.length;
    back.disabled = i === 0; back.hidden = i === n; next.textContent = i === n ? 'Close' : i === n - 1 ? 'Finish' : 'Next';
    let h = i < n ? `<div class="row between xs mute"><span>Step ${i + 1} of ${n} · ${esc(STEPS[i])}</span><span>About 10 minutes</span></div><div style="margin:6px 0 14px">${bar((i + 1) / n)}</div>` : '';
    const st = (k, v) => `<div class="stat"><span class="k">${k}</span><span class="v" style="font-size:20px">${v}</span></div>`;
    if (i === 0) h += `<h3>This week, ${esc(shortDate(w.ds[0]))} to ${esc(shortDate(T))}</h3><div class="stats s4" style="margin-top:10px">${[['Tasks done', w.doneT], ['Prayers', `${w.prayers} of 35`], ['Workouts', w.workouts], ['Spent', egp(w.spent)], ['Water', `${w.water} glasses`], ['Evening checks', `${w.checks} of 7`], ['XP this week', fmt(w.xpTotal)], ['Sleep', w.sleep.length ? (w.sleep.reduce((a, b) => a + b, 0) / w.sleep.length).toFixed(1) + ' h' : '–']].map(([k, v]) => st(k, v)).join('')}</div><h3 style="margin:16px 0 6px">XP by day</h3>${bars(w.ds.map(x => Object.values(S.days[x]?.xp || {}).reduce((a, b) => a + b, 0)), w.ds.map(x => DOW3[dow(x)]), { h: 100, label: 'XP a day this week' })}`;
    if (i === 1) { const plan = S.weeks?.[weekStart(T)]?.priorities || [], done = new Set(tasks().filter(t => t.done && w.ds.includes(t.doneDate)).map(t => t.title.toLowerCase()));
      h += `<h3>Priorities you finished</h3>${w.donePrio.length ? `<div class="list">${w.donePrio.map(t => `<div class="item done"><span class="tick" aria-hidden="true" aria-checked="true">${icon('check')}</span><div class="grow t">${esc(t.title)}</div><span class="xs mute">${esc(shortDate(t.doneDate))}</span></div>`).join('')}</div>` : '<p class="mute sm">None marked as a priority this week. That\u2019s fine.</p>'}
      ${plan.length ? `<h3 style="margin-top:14px">The three you planned last Friday</h3><div class="list">${plan.map(p => `<div class="item ${done.has(p.toLowerCase()) ? 'done' : ''}"><span class="chip ${done.has(p.toLowerCase()) ? 'ok' : ''}">${done.has(p.toLowerCase()) ? 'Done' : 'Open'}</span><div class="grow t">${esc(p)}</div></div>`).join('')}</div>` : ''}`; }
    if (i === 2) { const un = tasks().filter(t => isOpen(t) && t.date && t.date <= T), inbox = tasks().filter(t => isOpen(t) && !t.date);
      const rowU = (t, inb) => `<div class="item"><div class="grow"><div class="t">${esc(t.title)}</div><div class="meta">${inb ? 'Inbox' : `Due ${esc(shortDate(t.date))}`}</div></div><button class="btn sm" data-mv="${esc(t.id)}">Next week</button><button class="btn ghost sm" data-ib="${esc(t.id)}" ${inb ? 'hidden' : ''}>Inbox</button><button class="btn ghost sm" data-drop="${esc(t.id)}">Let go</button></div>`;
      h += `<h3>Unfinished this week</h3><p class="mute sm">Move each to next week, back to the Inbox, or let it go. Each choice gives 2 Mind XP.</p>${un.length ? `<div class="list">${un.map(t => rowU(t)).join('')}</div>` : '<p class="mute sm">Nothing left over. Nice.</p>'}<h3 style="margin-top:14px">Your Inbox · ${inbox.length}</h3>${inbox.length ? `<div class="list">${inbox.map(t => rowU(t, true)).join('')}</div>` : '<p class="mute sm">Your Inbox is empty.</p>'}`; }
    if (i === 3) { const hb = Object.entries(S.settings.habits || {});
      h += `<h3>Your two habits this week</h3>${hb.map(([k, nm]) => { const kept = w.ds.filter(x => S.days[x]?.habits?.[k] === 'yes').length, marked = w.ds.filter(x => S.days[x]?.habits?.[k]).length;
        return `<div class="item" style="align-items:flex-start"><div class="grow"><div class="t">${esc(nm)}</div><div class="row" style="gap:4px;margin-top:6px" aria-label="${esc(nm)}: kept ${kept} of 7 days">${w.ds.map(x => { const v = S.days[x]?.habits?.[k]; return `<span class="hb-dot ${v === 'yes' ? 'on' : v === 'no' ? 'no' : ''}" title="${DOW3[dow(x)]}: ${v === 'yes' ? 'kept' : v === 'no' ? 'not today' : 'not marked'}">${DOW3[dow(x)][0]}</span>`; }).join('')}</div></div><b class="num">${kept} of 7</b></div><p class="xs mute" style="margin:-2px 0 8px">${marked < 7 ? `${7 - marked} day${7 - marked === 1 ? '' : 's'} not marked.` : 'Marked every day.'}</p>`; }).join('') || '<p class="mute sm">No habits set. You can add them in You.</p>'}`; }
    if (i === 4) { const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm); h += `<h3>Money</h3>${[['Money left', `${egp(ml.value)} <span class="mute xs">${ml.kind === 'actual' ? 'reported' : 'expected'}</span>`], ['Expected now', egp(mm.expected)], ['Spent this week', egp(w.spent)], ['Payments not settled', mm.unpaid.length ? `${egp(mm.owed)} · ${plural(mm.unpaid.length, 'payment')}` : 'None']].map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('')}${w.byCat.length ? `<h3 style="margin:14px 0 6px">Where it went this week</h3>${w.byCat.slice(0, 4).map(([c, a]) => `<div class="kv"><span>${esc(c)}</span><b>${egp(a)} <span class="mute xs">${pct(a / Math.max(1, w.spent))}</span></b></div>`).join('')}` : ''}<p class="note">If Money left looks wrong, report the real figure on the Money page.</p>`; }
    if (i === 5) { const c = Object.entries(S.career || {}).find(([, x]) => x.week === isoWeek(T));
      h += `<h3>This week's career step</h3>${c ? `<div class="item ${c[1].done ? 'done' : ''}"><button class="tick" role="checkbox" aria-checked="${!!c[1].done}" data-cs="${esc(c[0])}" aria-label="${esc(c[1].step)}">${icon('check')}</button><div class="grow t">${esc(c[1].step)}</div></div>` : '<p class="mute sm">No step set this week.</p>'}<h3 style="margin-top:14px">Next career step</h3><p class="mute sm">One small, concrete step for ${esc(shortDate(nextSat))} to ${esc(shortDate(addDays(nextSat, 6)))}.</p><input class="input" id="rv-step" maxlength="160" value="${esc(draft.step)}" placeholder="For example: finish one Power BI lesson" style="margin-top:8px" aria-label="Next career step">`; }
    if (i === 6) h += `<h3>Three priorities for next week</h3><p class="mute sm">${esc(shortDate(nextSat))} to ${esc(shortDate(addDays(nextSat, 6)))}. Leave any empty.</p>${[0, 1, 2].map(k => `<input class="input" id="rv-f${k}" maxlength="140" value="${esc(draft.focus[k])}" placeholder="Priority ${k + 1}" aria-label="Priority ${k + 1}" style="margin-top:8px">`).join('')}<p class="note">At the end you can choose to add them as tasks. Nothing is added unless you confirm.</p>`;
    if (i === 7) h += `<h3>What went well?</h3><textarea class="input" id="rv-w" rows="3" maxlength="500" placeholder="One or two things you're glad about">${esc(draft.wins)}</textarea><h3 style="margin-top:14px">What would you change?</h3><textarea class="input" id="rv-l" rows="2" maxlength="500">${esc(draft.lesson)}</textarea>`;
    if (i === n) { const k = keptWeeks(S.days).length; h += `<div class="empty" style="padding-top:8px"><div class="ic" style="color:var(--body-ink)">${icon('tree')}</div><h4>Week planned</h4><p class="sm">+50 Mind. Your olive tree has ${plural(k, 'kept week')}: ${esc(treeStage(k))}.</p></div>${draft.focus.filter(Boolean).length ? `<h3>Next week</h3><ol class="sm">${draft.focus.filter(Boolean).map(f => `<li>${esc(f)}</li>`).join('')}</ol>${draft.added ? `<p class="sm" role="status">Added as tasks.</p>` : (() => { const have = new Set(tasks().filter(t => isOpen(t)).map(t => t.title.toLowerCase())), add = draft.focus.filter(Boolean).map((f, k) => [f, addDays(nextSat, k)]).filter(([f]) => !have.has(f.toLowerCase())); return add.length ? `<section class="card flat" style="margin-top:10px"><h3>Add them as tasks?</h3><p class="xs mute">Each becomes a secondary priority on its day. Nothing is added until you confirm.</p><div class="list">${add.map(([f, d]) => `<div class="kv"><span>${esc(f)}</span><b>${esc(niceDate(d))}</b></div>`).join('')}</div><button class="btn pri block" id="rv-add" style="margin-top:10px">Add ${add.length} task${add.length === 1 ? '' : 's'}</button></section>` : '<p class="xs mute">They\u2019re already on your list as tasks.</p>'; })()}` : ''}`; }
    box.innerHTML = h;
    box.querySelector('#rv-add')?.addEventListener('click', () => { const have = new Set(tasks().filter(t => isOpen(t)).map(t => t.title.toLowerCase())); draft.focus.filter(Boolean).forEach((f, k) => { if (!have.has(f.toLowerCase())) newTask({ title: f, date: addDays(nextSat, k), area: 'mind', second: true }); }); draft.added = true; toast('Added as tasks'); draw(); });
    const xp2 = st2 => xpAdd(st2.days[T] ||= newDay(T), 'mind', 2);
    box.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { update(st => { const t = st.tasks[b.dataset.mv]; if (!t.date) t.first = nextSat; t.date = nextSat; t.main = false; t.second = false; xp2(st); }); draw(); });
    box.querySelectorAll('[data-ib]').forEach(b => b.onclick = () => { update(st => { Object.assign(st.tasks[b.dataset.ib], { date: null, first: null, main: false, second: false }); xp2(st); }); draw(); });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { update(st => { Object.assign(st.tasks[b.dataset.drop], { dropped: true, status: 'dropped', main: false, second: false }); xp2(st); }); draw(); });
    box.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { update(st => { const c = st.career[b.dataset.cs]; c.done = !c.done; c.doneDate = c.done ? T : null; xpAdd(st.days[T] ||= newDay(T), 'career', c.done ? 40 : -40); }); draw(); });
  }
  draw();
}
