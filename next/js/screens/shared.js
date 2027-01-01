// Helpers shared by the screens: reading and changing days and tasks with the XP rules applied in one place.
import { state, update } from '../core/store.js';
import { today, dow, addDays } from '../core/time.js';
import { PLAN, REST } from '../calc/workouts.js';
import { uid } from '../core/format.js';
export const S = () => state();
export const day = (x, st = state()) => st.days[x] || { date: x, xp: {}, prayers: [], spends: [], habits: {}, water: 0 };
export function putDay(x, fn, opts) { update(st => { const d = JSON.parse(JSON.stringify(day(x, st))); fn(d); st.days[x] = d; }, opts); }
export const xpAdd = (d, area, n) => { d.xp = d.xp || {}; d.xp[area] = (d.xp[area] || 0) + n; };
export const isLong = (x, st = state()) => (st.settings.longDays || []).includes(dow(x));
export const isTrain = (x, st = state()) => (st.settings.trainDays || []).includes(dow(x));
export const planFor = x => isTrain(x) ? PLAN[dow(x)] || REST : REST;
export const dayType = x => isLong(x) ? (state().settings.longLabel || 'Long day') : dow(x) === 5 ? 'Free day' : `${state().settings.workName || 'Work'} day`;
export const tasks = () => Object.entries(state().tasks).map(([id, t]) => ({ id, ...t }));
export const effDate = t => (t.done || !t.date) ? t.date : (t.date < today() ? today() : t.date);
export const newDay = x => ({ date: x, xp: {}, prayers: [], spends: [], habits: {}, water: 0 });
export function todayList() { const T = today(); return tasks().filter(t => !t.dropped && t.date && (t.done ? t.doneDate === T : effDate(t) === T)).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (a.priority === 'high' ? -1 : 0) - (b.priority === 'high' ? -1 : 0) || (a.created || 0) - (b.created || 0)); }
/** Tick or un-tick a task. Un-ticking takes the XP back from the day it was earned, not from today (fixes finding 13). */
export function toggleTask(id) { update(st => { const t = st.tasks[id]; const T = today(); if (!t.done) { t.done = true; t.doneDate = T; t.doneAt = Date.now(); t.status = 'done'; const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, t.area || 'mind', 10); } else { const was = t.doneDate; t.done = false; t.doneDate = null; t.doneAt = null; t.status = 'open'; const d = st.days[was]; if (d) xpAdd(d, t.area || 'mind', -10); } }); }
export function newTask(o) {
  const id = uid(), T = today(), date = o.date === undefined ? T : o.date;
  update(st => { st.tasks[id] = { title: o.title, description: o.description || '', space: o.space || 'personal', area: o.area || (o.space === 'work' ? 'career' : 'mind'), date, first: date, created: Date.now(), main: false, second: false, done: false, priority: o.priority || 'normal', status: o.status || 'open', project: o.project || '', reminder: o.reminder || '', remindOn: o.remindOn || '' };
    const x = st.tasks[id]; if (o.status === 'done') { x.done = true; x.doneDate = T; x.doneAt = Date.now(); xpAdd(st.days[T] ||= newDay(T), x.area, 10); } if (o.status === 'dropped') x.dropped = true;
    if (date === null) xpAdd(st.days[T] ||= newDay(T), 'mind', 1); });
  if ((o.main || o.second) && !['done', 'dropped'].includes(o.status)) setRank(id, o.main ? 'main' : 'second', date || T);
  return id;
}
export const weekDates = T => Array.from({ length: 7 }, (_, i) => addDays(T, i - 6));

/** Make a task the day's main priority, a secondary one, or neither. Other tasks keep their place; nothing is deleted.
 *  A day has one main and at most two secondary priorities: the newest pick wins, the one it replaces stays on the list. */
export function setRank(id, rank, x = today()) {
  update(st => {
    const t = st.tasks[id]; if (!t) return; const T = today();
    if (rank && (!t.date || t.date > x || t.done)) { t.date = x; t.first ||= x; }
    const same = Object.values(st.tasks).filter(o => o !== t && !o.dropped && !o.done && o.date && (o.date < T ? T : o.date) === (x < T ? T : x));
    t.main = rank === 'main'; t.second = rank === 'second'; t.rankAt = Date.now();
    if (rank === 'main') same.forEach(o => { if (o.main) { o.main = false; o.second = true; o.rankAt = Date.now() - 1; } });
    const seconds = same.filter(o => o.second).sort((a, b) => (b.rankAt || 0) - (a.rankAt || 0));
    const room = rank === 'second' ? 1 : 2; seconds.slice(room).forEach(o => { o.second = false; });
  });
}
