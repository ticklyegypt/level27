// Plan: today's list, the week ahead, the Inbox, projects and a month calendar.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, shortDate, dow, DOW3, monthKey, daysInMonth, monthName, diffDays, isoWeek } from '../core/time.js';
import { fmt, plural, pct } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, areaChip, chip, bar, tick, seg, stat, kv } from '../ui/components.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { tasks, effDate, todayList, toggleTask, xpAdd, dayType, newDay } from './shared.js';
import { views, filterTasks, groupBy, priorities, isOpen, waited, projectProgress } from '../calc/plan.js';
import { taskForm } from '../flows/taskform.js';
import { weekStart } from '../flows/review.js';
export const title = 'Plan';
const TABS = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['upcoming', 'Upcoming'], ['overdue', 'Overdue'], ['inbox', 'Inbox'], ['completed', 'Completed'], ['projects', 'Projects'], ['week', 'Week'], ['month', 'Month']];
// Filters stay for this visit only; they aren't saved.
const F = { space: 'all', q: '', focusQ: false };
const filtered = () => filterTasks(tasks(), F);
const statusChip = t => t.status === 'doing' ? '<span class="chip info">In progress</span>' : t.status === 'waiting' ? '<span class="chip">Waiting</span>' : '';
const row = (t, T, o = {}) => `<div class="item ${t.done ? 'done' : ''}">${tick(t.done, `data-act="tick" data-id="${esc(t.id)}"`, `${t.done ? 'Done' : 'Mark done'}, ${t.title}`)}<button class="grow t-btn" data-act="edit" data-id="${esc(t.id)}" aria-label="Edit ${esc(t.title)}"><div class="t">${t.main && !t.done ? '<span class="chip info" style="margin-inline-end:6px">Main</span>' : t.second && !t.done ? '<span class="chip" style="margin-inline-end:6px">Priority</span>' : ''}${esc(t.title)}</div><div class="meta">${areaChip(t.area || 'mind')}${(t.space || 'personal') === 'work' ? `<span class="chip">${esc(state().settings.workName || 'Work')}</span>` : ''}${statusChip(t)}${t.priority === 'high' ? '<span class="chip warn">High</span>' : t.priority === 'low' ? '<span class="chip">Low</span>' : ''}${t.project && state().projects[t.project] ? `<span>${esc(state().projects[t.project].name)}</span>` : ''}${o.showDate && t.date ? `<span>${esc(shortDate(t.date))}</span>` : ''}${o.doneOn && t.doneDate ? `<span>Done ${esc(shortDate(t.doneDate))}</span>` : ''}${t.reminder && !t.done ? `<span>${icon('bell').replace('<svg class=""', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${t.remindOn && t.remindOn !== T ? esc(shortDate(t.remindOn)) + ' ' : ''}${esc(t.reminder)}</span>` : ''}${waited(t, T) ? `<span class="warn-t">Moved ${plural(waited(t, T), 'day')}</span>` : ''}</div></button>${o.inbox ? `<button class="btn sm" data-act="plan-on" data-id="${esc(t.id)}" data-d="${T}">Today</button><button class="btn ghost sm" data-act="plan-on" data-id="${esc(t.id)}" data-d="${addDays(T, 1)}">Tomorrow</button>` : ''}${o.overdue ? `<button class="btn sm" data-act="plan-on" data-id="${esc(t.id)}" data-d="${T}" aria-label="Keep ${esc(t.title)} for today">Today</button><button class="btn ghost sm" data-act="drop" data-id="${esc(t.id)}">Let go</button>` : ''}</div>`;
const list = (xs, T, o) => `<div class="list">${xs.map(t => row(t, T, o)).join('')}</div>`;
function tabs(cur, V) {
  const n = { today: V.today.filter(isOpen).length, tomorrow: V.tomorrow.filter(isOpen).length, upcoming: V.upcoming.length, overdue: V.overdue.length, inbox: V.inbox.length };
  return `<nav class="tabs" aria-label="Plan views" data-tabs>${TABS.map(([k, l]) => `<a href="#/plan/${k}" ${k === cur ? 'aria-current="page"' : ''}>${l}${n[k] ? ` <span class="count${k === 'overdue' ? ' warn' : ''}">${n[k]}</span>` : ''}</a>`).join('')}</nav>`;
}
function toolbar(S) {
  return `<div class="row plan-bar" style="gap:10px;margin:-4px 0 14px">${seg('space', [['all', 'All'], ['personal', 'Personal'], ['work', S.settings.workName || 'Work']], F.space)}<label class="sr" for="plan-q">Search tasks</label><input class="input grow" id="plan-q" type="search" placeholder="Search tasks (press /)" value="${esc(F.q)}" style="min-width:160px;max-width:340px"></div>`;
}
function todayView(S, T, V) {
  const P = priorities(V.today), open = V.today.filter(isOpen), done = V.today.filter(t => t.done);
  return `<div class="grid"><div>${card(niceDate(T), open.length ? list(open, T) : empty('check', 'Nothing left today', done.length ? `You finished ${plural(done.length, 'task')}.` : 'Add a task or pick one of today\u2019s ideas.', '<button class="btn pri sm" data-act="add">Add a task</button>'), { sub: `${open.length} open · ${done.length} done`, action: '<button class="btn ghost sm" data-act="add">' + icon('plus') + ' Add</button>' })}
  ${done.length ? card('Done today', list(done, T)) : ''}</div>
  <div>${card('Today at a glance', `<div class="stats s2">${stat('Main priority', P.main ? esc(P.main.title) : 'Not set')}${stat('Secondary', P.second.length + ' of 2')}${stat('Open', open.length)}${stat('Moved from before', open.filter(t => waited(t, T)).length)}</div><p class="note">${esc(dayType(T))}. Unfinished tasks move to the next day by themselves and show how long they've waited.</p>`)}</div></div>`;
}
function dayView(S, T, x, xs, label, V) {
  const open = xs.filter(isOpen), done = xs.filter(t => t.done);
  return `<div class="grid"><div>${card(`${label} · ${niceDate(x)}`, open.length ? list(open, T) : empty('calendar', 'Nothing planned yet', `${dayType(x)}. Plan something, or keep it free.`, `<button class="btn pri sm" data-act="add-on" data-d="${x}">Add a task</button>`), { sub: `${open.length} planned`, action: `<button class="btn ghost sm" data-act="add-on" data-d="${x}">${icon('plus')} Add</button>` })}${done.length ? card('Done', list(done, T)) : ''}</div>
  <div>${card('From your Inbox', V.inbox.length ? list(V.inbox.slice(0, 6), T, { inbox: true }) : '<p class="mute sm">Nothing waiting.</p>', { sub: plural(V.inbox.length, 'idea') })}</div></div>`;
}
function upcomingView(S, T, V) {
  const g = groupBy(V.upcoming, t => t.date);
  return g.length ? `<div class="grid g3">${g.map(([x, xs]) => `<section class="card"><div class="card-head"><h3>${esc(niceDate(x))}</h3><span class="sub">in ${plural(diffDays(T, x), 'day')}</span><button class="btn ghost icon-btn sm" data-act="add-on" data-d="${x}" aria-label="Add a task on ${esc(niceDate(x))}">${icon('plus')}</button></div>${list(xs, T)}</section>`).join('')}</div>` : card('Upcoming', empty('calendar', 'Nothing after tomorrow yet', 'Tasks with a later due day show here, by day.', '<button class="btn pri sm" data-act="add">Plan a task</button>'));
}
function overdueView(S, T, V) {
  return card('Overdue', V.overdue.length ? `<p class="mute sm" style="margin-top:-6px">Past their due day and not done. They also show on Today until you finish them, pick a new day or let them go.</p>${list(V.overdue, T, { overdue: true, showDate: true })}` : empty('check', 'Nothing overdue', 'Everything is on time.'), { sub: plural(V.overdue.length, 'task') });
}
function inboxView(S, T, V) {
  return `<div class="grid"><div>${card('Inbox', V.inbox.length ? `<p class="mute sm" style="margin-top:-6px">Ideas waiting for a day. Plan one, or let it go in the Friday check-in.</p>${list(V.inbox, T, { inbox: true })}` : empty('inbox', 'Your Inbox is empty', 'Anything you capture quickly lands here to plan later.', '<button class="btn pri sm" data-act="add-inbox">Capture an idea</button>'), { sub: plural(V.inbox.length, 'idea'), action: '<button class="btn ghost sm" data-act="add-inbox">' + icon('plus') + ' Add</button>' })}</div>
  <div>${card('Let go', V.dropped.length ? `<div class="list">${V.dropped.map(t => `<div class="item done"><div class="grow t">${esc(t.title)}</div><button class="btn ghost sm" data-act="restore" data-id="${esc(t.id)}">Bring back</button></div>`).join('')}</div>` : '<p class="mute sm">Tasks you let go are kept here.</p>')}</div></div>`;
}
function completedView(S, T, V) {
  const g = groupBy(V.completed.slice(0, 120), t => t.doneDate || 'Unknown');
  return g.length ? `<div class="grid">${g.map(([x, xs]) => card(x === 'Unknown' ? 'Done, date not known' : x === T ? 'Today' : niceDate(x), list(xs, T), { sub: plural(xs.length, 'task') })).join('')}</div>` : card('Completed', empty('check', 'Nothing done yet', 'Tasks you tick show here, by the day you did them.'));
}
function weekView(S, T) {
  const ts = filtered().filter(t => !t.dropped && t.date), wp = S.weeks?.[weekStart(T)];
  return `${wp?.priorities?.length ? card('This week\u2019s priorities', `<ol class="sm" style="margin:0;padding-inline-start:20px">${wp.priorities.map(p => `<li style="margin:4px 0">${esc(p)}</li>`).join('')}</ol>`, { icon: 'target', sub: 'From the Friday check-in' }) : ''}<div class="grid g3">${Array.from({ length: 7 }, (_, i) => { const x = addDays(T, i), xs = ts.filter(t => (t.done ? t.doneDate === x : effDate(t) === x));
    return `<section class="card"><div class="card-head"><h3>${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DOW3[dow(x)]}</h3><span class="sub">${esc(shortDate(x))}</span><button class="btn ghost icon-btn sm" data-act="add-on" data-d="${x}" aria-label="Add a task on ${esc(niceDate(x))}">${icon('plus')}</button></div>${xs.length ? list(xs, T) : `<p class="mute sm">${esc(dayType(x))}. Nothing planned.</p>`}</section>`; }).join('')}</div>`;
}
function projectsView(S, T) {
  const ps = Object.entries(S.projects);
  return `<div class="grid g3">${ps.map(([id, p]) => { const ts = tasks().filter(t => t.project === id && !t.dropped), dn = ts.filter(t => t.done).length, pc = ts.length ? dn / ts.length : 0, dl = p.target ? diffDays(T, p.target) : null;
    return card(p.name, `<p class="sm mute">${esc(p.description || '')}</p><div class="row between xs" style="margin-top:12px"><span>${dn} of ${plural(ts.length, 'task')} done</span><b>${pct(pc)}</b></div><div style="margin-top:6px">${bar(pc, 'var(--blue)')}</div><div class="row" style="margin-top:10px;gap:6px">${chip(p.status === 'active' ? 'Active' : p.status === 'paused' ? 'Paused' : 'Done', p.status === 'active' ? 'info' : p.status === 'done' ? 'ok' : '')}${p.priority === 'high' ? chip('High', 'warn') : ''}${dl != null ? `<span class="xs mute">${dl >= 0 ? `${plural(dl, 'day')} to ${esc(shortDate(p.target))}` : `Target passed ${esc(shortDate(p.target))}`}</span>` : ''}</div>`, { tap: 'project:' + id, icon: 'folder' }); }).join('')}<section class="card">${empty('folder', 'New project', 'Group tasks under one goal with a target date.', '<button class="btn pri sm" data-act="new-project">Add a project</button>')}</section></div>`;
}
function monthView(S, T, mk) {
  const first = mk + '-01', n = daysInMonth(mk), lead = (dow(first) + 1) % 7, ts = tasks().filter(t => !t.dropped && t.date);
  const cells = Array.from({ length: lead }, () => '<div class="cal-cell empty" aria-hidden="true"></div>').join('') + Array.from({ length: n }, (_, i) => { const x = `${mk}-${String(i + 1).padStart(2, '0')}`, c = ts.filter(t => (t.done ? t.doneDate === x : effDate(t) === x)), dd = c.filter(t => t.done).length;
    return `<button class="cal-cell${x === T ? ' today' : ''}" data-act="day" data-d="${x}" aria-label="${esc(niceDate(x))}: ${plural(c.length, 'task')}"><span class="d">${i + 1}</span>${c.length ? `<span class="dots">${c.slice(0, 4).map(t => `<i style="background:var(--${t.area || 'mind'});opacity:${t.done ? .45 : 1}"></i>`).join('')}</span><span class="xs mute cal-n">${dd}/${c.length}</span>` : ''}</button>`; }).join('');
  const [y, m] = mk.split('-').map(Number), prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`, next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return card(monthName(mk), `<div class="cal"><div class="cal-head">${['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => `<span>${d}</span>`).join('')}</div><div class="cal-grid">${cells}</div></div>`, { action: `<a class="btn ghost icon-btn sm" href="#/plan/month/${prev}" aria-label="Previous month">${icon('back')}</a><a class="btn ghost icon-btn sm" href="#/plan/month/${next}" aria-label="Next month">${icon('chev')}</a>` });
}
export function render(S, r) {
  const T = today(), V = views(filtered(), T);
  // A printed page's QR code opens #/plan/day/YYYY-MM-DD: that day's tasks (the app still needs you signed in).
  const qd = r.rest[0] === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(r.rest[1] || '') ? r.rest[1] : null;
  const v = qd ? 'day' : TABS.some(t => t[0] === r.rest[0]) ? r.rest[0] : 'today';
  const body = qd ? dayView(S, T, qd, tasks().filter(t => !t.dropped && (t.done ? t.doneDate === qd : t.date === qd)), niceDate(qd), V) : v === 'today' ? todayView(S, T, V) : v === 'tomorrow' ? dayView(S, T, addDays(T, 1), V.tomorrow, 'Tomorrow', V) : v === 'upcoming' ? upcomingView(S, T, V) : v === 'overdue' ? overdueView(S, T, V) : v === 'inbox' ? inboxView(S, T, V) : v === 'completed' ? completedView(S, T, V) : v === 'projects' ? projectsView(S, T) : v === 'week' ? weekView(S, T) : monthView(S, T, /^\d{4}-\d{2}$/.test(r.rest[1] || '') ? r.rest[1] : monthKey(T));
  return pageHead('Plan', 'Tasks, days and projects', `<button class="btn pri" data-act="add" aria-keyshortcuts="n">${icon('plus')} Task</button>`) + tabs(v, V) + (['projects', 'month'].includes(v) ? '' : toolbar(S)) + body;
}
export function bind(root, r) {
  root.querySelectorAll('[data-seg=space]').forEach(b => b.onclick = () => { F.space = b.dataset.v; rerender(); });
  const q = root.querySelector('#plan-q'); if (q) { q.oninput = () => { F.q = q.value; F.focusQ = true; rerender(); }; if (F.focusQ) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); F.focusQ = false; } }
  const tb = root.querySelector('[data-tabs]'); if (tb) tb.onkeydown = e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const a = [...tb.querySelectorAll('a')], i = a.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); a[(i + (e.key === 'ArrowRight' ? 1 : a.length - 1)) % a.length].focus(); };
}
const rerender = () => import('../main.js').then(m => m.render());
// Keyboard on a computer: n for a new task, / to search (not while typing in a field or with a sheet open).
if (typeof document !== 'undefined') document.addEventListener('keydown', e => {
  if (!location.hash.startsWith('#/plan') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('#sheets .sheet') || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'n') { e.preventDefault(); const v = location.hash.split('/')[2]; taskForm(v === 'inbox' ? { date: null } : v === 'tomorrow' ? { date: addDays(today(), 1) } : { space: F.space === 'all' ? undefined : F.space }); }
  if (e.key === '/') { const q = document.getElementById('plan-q'); if (q) { e.preventDefault(); q.focus(); } }
});
export const actions = {
  tick: el => toggleTask(el.dataset.id), edit: el => taskForm({ id: el.dataset.id }), add: () => taskForm({ space: F.space === 'all' ? undefined : F.space, date: location.hash.includes('/inbox') ? null : location.hash.includes('/tomorrow') ? addDays(today(), 1) : undefined }), 'add-inbox': () => taskForm({ date: null }), 'add-on': el => taskForm({ date: el.dataset.d }),
  'plan-on': el => { const T = today(), x = el.dataset.d, id = el.dataset.id; update(st => { const t = st.tasks[id], fromInbox = !t.date; t.date = x; if (fromInbox) { t.first = x; xpAdd(st.days[T] ||= newDay(T), 'mind', 2); } }); toast(x === T ? 'Planned for today' : `Planned for ${niceDate(x)}`); },
  drop: el => { const T = today(), id = el.dataset.id; update(st => { Object.assign(st.tasks[id], { dropped: true, status: 'dropped', main: false, second: false }); xpAdd(st.days[T] ||= newDay(T), 'mind', 2); }); toast('Let go', { label: 'Undo', run: () => update(st => { Object.assign(st.tasks[id], { dropped: false, status: 'open' }); xpAdd(st.days[T] ||= newDay(T), 'mind', -2); }) }); },
  restore: el => update(st => { st.tasks[el.dataset.id].dropped = false; st.tasks[el.dataset.id].status = 'open'; }),
  day: el => { const x = el.dataset.d, T = today(), list = tasks().filter(t => !t.dropped && t.date && (t.done ? t.doneDate === x : effDate(t) === x)); openSheet({ title: niceDate(x), body: list.length ? `<div class="list">${list.map(t => row(t, T)).join('')}</div>` : empty('calendar', 'Nothing on this day', dayType(x)), foot: `<button class="btn pri block" data-act="add-on" data-d="${x}">Add a task on this day</button>`, init: s => { s.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; e.stopPropagation(); closeSheet(true); actions[b.dataset.act]?.(b); }); } }); },
  'new-project': () => projectForm(),
};
export const open = { project: (el, id) => projectPage(id) };
export function projectForm(id) {
  const p = id ? state().projects[id] : {};
  openSheet({ title: id ? 'Edit project' : 'New project', body: `<form id="pjf" class="col" novalidate><label class="field"><span>Name</span><input class="input" name="name" required maxlength="80" value="${esc(p.name || '')}" autofocus><small class="err" hidden>Give the project a name.</small></label><label class="field"><span>What is it for?</span><textarea class="input" name="description" rows="2" maxlength="400">${esc(p.description || '')}</textarea></label><div class="grid2"><label class="field"><span>Start</span><input class="input" type="date" name="start" value="${esc(p.start || today())}"></label><label class="field"><span>Target date</span><input class="input" type="date" name="target" value="${esc(p.target || '')}"></label></div><div class="grid2"><label class="field"><span>Status</span><select class="input" name="status">${[['active', 'Active'], ['paused', 'Paused'], ['done', 'Done']].map(([k, l]) => `<option value="${k}" ${k === (p.status || 'active') ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="field"><span>Priority</span><select class="input" name="priority">${[['normal', 'Normal'], ['high', 'High']].map(([k, l]) => `<option value="${k}" ${k === (p.priority || 'normal') ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div><label class="field"><span>Notes</span><textarea class="input" name="notes" rows="3" maxlength="1000">${esc(p.notes || '')}</textarea></label></form>`, foot: '<button class="btn pri block" form="pjf">Save</button>',
    init: el => { el.querySelector('#pjf').onsubmit = e => { e.preventDefault(); const f = e.target; if (!f.name.value.trim()) { f.querySelector('.err').hidden = false; f.name.focus(); return; } const o = Object.fromEntries(['name', 'description', 'start', 'target', 'status', 'priority', 'notes'].map(k => [k, f[k].value.trim()])); update(st => { st.projects[id || 'p' + Date.now().toString(36)] = { ...p, ...o }; }); closeSheet(true); toast('Project saved'); }; } });
}
function projectPage(id) {
  const S = state(), p = S.projects[id], T = today(); if (!p) return; const ts = tasks().filter(t => t.project === id && !t.dropped), open = ts.filter(t => !t.done), dn = ts.filter(t => t.done);
  openSheet({ title: p.name, wide: true, body: `<p class="mute">${esc(p.description || '')}</p><div class="stats s4" style="margin-top:12px">${stat('Progress', pct(ts.length ? dn.length / ts.length : 0))}${stat('Open', open.length)}${stat('Done', dn.length)}${stat('Target', p.target ? shortDate(p.target) : 'None', p.target ? plural(Math.max(0, diffDays(T, p.target)), 'day') + ' left' : '')}</div>${p.notes ? `<h3 style="margin:16px 0 6px">Notes</h3><p class="sm">${esc(p.notes)}</p>` : ''}<h3 style="margin:16px 0 6px">Open tasks</h3>${open.length ? `<div class="list">${open.map(t => row(t, T, { showDate: true })).join('')}</div>` : '<p class="mute sm">No open tasks.</p>'}${dn.length ? `<h3 style="margin:16px 0 6px">Done</h3><div class="list">${dn.map(t => row(t, T, { showDate: true })).join('')}</div>` : ''}`,
    foot: `<button class="btn ghost" data-pe>Edit project</button><button class="btn" data-pl>Link a task</button><button class="btn pri grow" data-pa>New task</button>`, init: el => { el.querySelector('[data-pe]').onclick = () => projectForm(id); el.querySelector('[data-pa]').onclick = () => taskForm({ project: id });
      el.querySelector('[data-pl]').onclick = () => { const free = tasks().filter(t => isOpen(t) && !t.project); openSheet({ title: `Link a task to ${p.name}`, body: free.length ? `<div class="list">${free.map(t => `<button class="item t-btn" data-l="${esc(t.id)}" style="width:100%;text-align:start"><span class="dot" style="background:var(--${t.area || 'mind'})"></span><span class="grow t">${esc(t.title)}</span><span class="xs mute">${t.date ? esc(shortDate(t.date)) : 'Inbox'}</span></button>`).join('')}</div>` : '<p class="mute sm">Every open task already has a project.</p>', init: s2 => s2.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { update(st => { st.tasks[b.dataset.l].project = id; }); toast('Linked'); projectPage(id); }) }); }; el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; e.stopPropagation(); if (b.dataset.act === 'tick') { toggleTask(b.dataset.id); projectPage(id); } else if (b.dataset.act === 'edit') taskForm({ id: b.dataset.id }); }); } });
}
