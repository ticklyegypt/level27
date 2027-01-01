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
export function todayList() { const T = today(); return tasks().filter(t => !t.dropped && t.date && (t.done ? t.doneDate === T : effDate(t) === T)).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (a.priority === 'high' ? -1 : 0) - (b.priority === 'high' ? -1 : 0) || (a.created || 0) - (b.created || 0)); }
/** Tick or un-tick a task. Un-ticking takes the XP back from the day it was earned, not from today (fixes finding 13). */
export function toggleTask(id) { update(st => { const t = st.tasks[id]; const T = today(); if (!t.done) { t.done = true; t.doneDate = T; t.status = 'done'; const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, t.area || 'mind', 10); } else { const was = t.doneDate; t.done = false; t.doneDate = null; t.status = 'open'; const d = st.days[was]; if (d) xpAdd(d, t.area || 'mind', -10); } }); }
export function newTask(o) { const id = uid(); const T = today(); update(st => { st.tasks[id] = { title: o.title, description: o.description || '', space: o.space || 'personal', area: o.area || (o.space === 'work' ? 'career' : 'mind'), date: o.date === undefined ? T : o.date, first: o.date === undefined ? T : o.date, created: Date.now(), main: !!o.main, done: false, priority: o.priority || 'normal', status: 'open', project: o.project || '', reminder: o.reminder || '' }; if (o.main) for (const [k, x] of Object.entries(st.tasks)) if (k !== id && x.main && (x.date === (o.date ?? T))) x.main = false; if (o.date === null) { const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; xpAdd(d, 'mind', 1); } }); return id; }
export const weekDates = T => Array.from({ length: 7 }, (_, i) => addDays(T, i - 6));
