// Task views for Plan. Pure functions of the task list and today's date, so they can be tested on their own.
// Rollover: an unfinished task with a past date shows on today (and in Overdue) until it's done or let go.
import { addDays, diffDays } from '../core/time.js';
import { isActive, counts, isDeleted, isArchived } from './taskops.js';
export const STATUS = [['open', 'To do'], ['doing', 'In progress'], ['waiting', 'Waiting'], ['done', 'Done'], ['dropped', 'Let go']];
/** Open: not done, not let go, not archived and not deleted. */
export const isOpen = t => !t.done && !t.dropped && isActive(t);
export const effDate = (t, T) => (t.done || !t.date) ? t.date : (t.date < T ? T : t.date);
export const waited = (t, T) => t.first && t.first < T && t.date && t.date <= T && isOpen(t) ? diffDays(t.first, T) : 0;
const byRank = (a, b) => (b.main ? 2 : b.second ? 1 : 0) - (a.main ? 2 : a.second ? 1 : 0) || (a.priority === 'high' ? -1 : a.priority === 'low' ? 1 : 0) - (b.priority === 'high' ? -1 : b.priority === 'low' ? 1 : 0) || (a.created || 0) - (b.created || 0);
export function filterTasks(ts, { space = 'all', q = '' } = {}) {
  const s = q.trim().toLowerCase();
  return ts.filter(t => (space === 'all' || (t.space || 'personal') === space) && (!s || `${t.title} ${t.description || ''}`.toLowerCase().includes(s)));
}
/** The task lists for each Plan view. */
export function views(all, T) {
  const ts = all.filter(isActive), tm = addDays(T, 1), open = ts.filter(isOpen);
  const on = x => ts.filter(t => !t.dropped && t.date && (t.done ? t.doneDate === x : effDate(t, T) === x)).sort(byRank);
  const upcoming = open.filter(t => t.date && t.date > tm).sort((a, b) => a.date.localeCompare(b.date) || byRank(a, b));
  return {
    today: on(T), tomorrow: on(tm), upcoming,
    overdue: open.filter(t => t.date && t.date < T).sort((a, b) => a.date.localeCompare(b.date)),
    completed: ts.filter(t => t.done).sort((a, b) => (b.doneDate || '').localeCompare(a.doneDate || '') || (b.doneAt || 0) - (a.doneAt || 0)),
    inbox: open.filter(t => !t.date).sort((a, b) => (b.created || 0) - (a.created || 0)),
    dropped: ts.filter(t => t.dropped),
    archived: all.filter(isArchived).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0)),
    deleted: all.filter(isDeleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)),
  };
}
/** Group a list by a key (kept in order), e.g. upcoming tasks by date or completed tasks by the day they were done. */
export function groupBy(list, f) { const m = new Map(); for (const x of list) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m]; }
/** Today's priorities: the main one, up to two secondary ones, what else is open and what's done. */
export function priorities(todayList) {
  const open = todayList.filter(isOpen), done = todayList.filter(t => t.done);
  const ranked = (k) => todayList.filter(t => t[k]).sort((a, b) => (b.rankAt || 0) - (a.rankAt || 0));
  const mains = ranked('main'), main = mains[0] || null;
  const second = [...ranked('second'), ...mains.slice(1)].filter((t, i, a) => t !== main && a.indexOf(t) === i).slice(0, 2);
  const rest = open.filter(t => t !== main && !second.includes(t));
  return { main, second, rest, open, done };
}
/** The tasks that count for a project: not deleted, not let go, and not archived unless done (a finished task put away still counts). */
export const inProject = (t, id) => t.project === id && counts(t) && !t.dropped && (!t.archived || t.done);
/** How far a project has come: share of its tasks done (tasks let go, deleted or archived unfinished don't count). */
export function projectProgress(ts, id) { const mine = ts.filter(t => inProject(t, id)), dn = mine.filter(t => t.done).length; return { total: mine.length, done: dn, open: mine.length - dn, pc: mine.length ? dn / mine.length : 0 }; }
