// Task management: edit lives in the task form; this file holds reschedule, duplicate, archive and delete.
// Pure functions on the app's state (st), so the rules can be tested on their own and every screen applies them the same way.
//
// Nothing here removes a task record. Archive and delete are fields on the task, synced like any other change:
//   archived: true, archivedAt   out of sight in Plan and Today, history kept (its XP and done count stay)
//   deleted: true, deletedAt      gone from every list, count and reminder; kept in Plan > Recently deleted to bring back
// A deletion on one device reaches the others through the normal record merge, and can be undone on any of them.
//
// XP rule: a done task gave 10 XP to the day it was done. Deleting it takes those 10 XP back from that day and notes
// what was taken (deletedXp). Bringing it back gives exactly that back, once, and clears the note. Archiving changes no XP.
// The small planning XP (capturing to the Inbox, planning an idea, letting a task go) was for an action on that day
// and isn't tied to the task, so it stays.
//
// Reminders: a deleted or archived task keeps its reminder time aside (parkedReminder) with an empty reminder, so no
// reminder sender sends it, the one already running on the account included. Restoring or unarchiving puts it back.
//
// Priority: a deleted or archived task stops being the day's main or secondary priority, and remembers which it was
// (parkedRank). Bringing it back makes it that again only if the place is still free on its day (one main, two
// secondary); otherwise it comes back as an ordinary task, so nothing already chosen is pushed out.
function parkRank(t) { if (!t.parkedRank && (t.main || t.second)) t.parkedRank = t.main ? 'main' : 'second'; t.main = false; t.second = false; }
function unparkRank(st, t) {
  if (t.deleted || t.archived) return; // still put away: keep it remembered
  const r = t.parkedRank; t.parkedRank = null;
  if (!r || t.done || t.dropped || !t.date) return;
  const same = Object.values(st.tasks || {}).filter(o => o !== t && !o.deleted && !o.archived && !o.done && !o.dropped && o.date === t.date);
  if (r === 'main' && !same.some(o => o.main)) t.main = true;
  else if (same.filter(o => o.second).length < 2) t.second = true;
}
const newDay = x => ({ date: x, xp: {}, prayers: [], spends: [], habits: {}, water: 0 });
const addXp = (d, area, n) => { d.xp = d.xp || {}; d.xp[area] = (d.xp[area] || 0) + n; };
export const TASK_XP = 10;

export const isDeleted = t => !!t?.deleted;
export const isArchived = t => !!t?.archived && !t?.deleted;
/** A task that shows in planning lists: not deleted and not archived. */
export const isActive = t => !!t && !t.deleted && !t.archived;
/** A task that counts in history (badges, reports, project progress, the week's look back): anything not deleted. */
export const counts = t => !!t && !t.deleted;

function park(t) {
  if (!t.parkedReminder && (t.reminder || t.remindOn)) t.parkedReminder = { reminder: t.reminder || '', remindOn: t.remindOn || '' };
  t.reminder = ''; t.remindOn = '';
}
function unpark(t) {
  if (t.deleted || t.archived || !t.parkedReminder) return;
  if (!t.reminder) { t.reminder = t.parkedReminder.reminder || ''; t.remindOn = t.parkedReminder.remindOn || ''; }
  t.parkedReminder = null;
}

/** Delete a task (it moves to Recently deleted). Returns false if there's no such task or it's already deleted. */
export function deleteTask(st, id, now = Date.now()) {
  const t = st.tasks?.[id]; if (!t || t.deleted) return false;
  t.deleted = true; t.deletedAt = now; parkRank(t); t.deletedXp = null;
  if (t.done && t.doneDate && st.days?.[t.doneDate]) { const area = t.area || 'mind'; addXp(st.days[t.doneDate], area, -TASK_XP); t.deletedXp = { date: t.doneDate, area, n: TASK_XP }; }
  park(t); return true;
}
/** Bring a deleted task back, as it was (archived ones go back to the Archive). XP taken on delete comes back once. */
export function restoreTask(st, id, now = Date.now()) {
  const t = st.tasks?.[id]; if (!t || !t.deleted) return false;
  t.deleted = false; t.deletedAt = null; t.restoredAt = now;
  const x = t.deletedXp; t.deletedXp = null;
  if (x?.n && t.done) addXp(st.days[x.date] ||= newDay(x.date), x.area, x.n);
  unpark(t); unparkRank(st, t); return true;
}
export function archiveTask(st, id, now = Date.now()) {
  const t = st.tasks?.[id]; if (!t || t.deleted || t.archived) return false;
  t.archived = true; t.archivedAt = now; parkRank(t); park(t); return true;
}
export function unarchiveTask(st, id) {
  const t = st.tasks?.[id]; if (!t || t.deleted || !t.archived) return false;
  t.archived = false; t.archivedAt = null; unpark(t); unparkRank(st, t); return true;
}
/** A new task with the same details: new id, not done, no XP, no priority, on the same day (or in the Inbox). */
export function duplicateTask(st, id, newId, now = Date.now()) {
  const t = st.tasks?.[id]; if (!t || !newId || st.tasks[newId]) return null;
  const date = t.date || null;
  st.tasks[newId] = { title: t.title, description: t.description || '', space: t.space || 'personal', area: t.area || 'mind', date, first: date, created: now, main: false, second: false, done: false, doneDate: null, doneAt: null,
    priority: t.priority || 'normal', status: 'open', project: t.project && st.projects?.[t.project] ? t.project : '', reminder: t.parkedReminder?.reminder || t.reminder || '', remindOn: t.parkedReminder?.remindOn || t.remindOn || '', copyOf: id };
  return newId;
}
/** Give an open task a new due day. Its first day stays, so "moved N days" still counts from when it was first planned.
 *  A reminder set for the old due day moves with it; a reminder on a day of its own stays. */
export function rescheduleTask(st, id, date) {
  const t = st.tasks?.[id]; if (!t || t.deleted || t.done || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const was = t.date; t.date = date; t.first ||= date; t.main = false; t.second = false; t.reminded = null;
  if (t.remindOn && t.remindOn === was) t.remindOn = date;
  if (t.parkedReminder?.remindOn === was && was) t.parkedReminder.remindOn = date;
  return true;
}
const list = (st, f) => Object.entries(st.tasks || {}).map(([id, t]) => ({ id, ...t })).filter(f);
export const deletedTasks = st => list(st, isDeleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
export const archivedTasks = st => list(st, isArchived).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
