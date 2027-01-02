// A task's options: priorities, move, reschedule, edit, duplicate, let go, archive and delete (with a confirmation).
// Every change can be undone from its message, and a deleted task can be brought back later from Plan > Recently deleted.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, shortDate } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { field } from '../ui/components.js';
import { isOpen } from '../calc/plan.js';
import { TASK_XP } from '../calc/taskops.js';
import { setRank, xpAdd, newDay, taskDelete, taskRestore, taskArchive, taskUnarchive, taskDuplicate, taskReschedule } from '../screens/shared.js';
import { taskForm } from './taskform.js';

const when = x => x === today() ? 'today' : x === addDays(today(), 1) ? 'tomorrow' : niceDate(x);
/** The fields a move changes, so Undo can put them back exactly. */
const keep = t => ({ date: t.date ?? null, first: t.first ?? null, remindOn: t.remindOn || '', main: !!t.main, second: !!t.second, reminded: t.reminded ?? null, parkedReminder: t.parkedReminder ? { ...t.parkedReminder } : t.parkedReminder ?? null });
const putBack = (id, was) => update(st => { if (st.tasks[id]) Object.assign(st.tasks[id], was); });

export function deleteNow(id) {
  if (!taskDelete(id)) return false;
  toast('Task deleted', { label: 'Undo', run: () => { if (taskRestore(id)) toast('Task brought back'); } });
  return true;
}
/** Ask before deleting. Says what happens to its XP, reminder and project, and where to find it again. */
export function confirmDelete(id, after) {
  const S = state(), t = S.tasks[id]; if (!t || t.deleted) return;
  const p = t.project && S.projects[t.project], facts = [
    t.done && t.doneDate ? `The ${TASK_XP} XP it gave on ${esc(niceDate(t.doneDate))} is taken back, and given back if you restore it.` : '',
    t.reminder ? 'Its reminder is turned off.' : '',
    p ? `It stops counting in the project ${esc(p.name)}.` : '',
    t.main || t.second ? 'It comes off today\u2019s priorities.' : ''].filter(Boolean);
  openSheet({ title: 'Delete this task?', body: `<p><b>${esc(t.title)}</b></p>${facts.length ? `<ul class="sm" style="margin:8px 0 0;padding-inline-start:20px">${facts.map(f => `<li style="margin:4px 0">${f}</li>`).join('')}</ul>` : ''}<p class="note">It moves to Plan, Recently deleted, on all your devices. You can bring it back there any time; nothing is removed for good.</p>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn danger grow" data-confirm-delete>Delete task</button>',
    init: el => el.querySelector('[data-confirm-delete]').addEventListener('click', e => { e.stopPropagation(); closeSheet(true); if (deleteNow(id)) after?.(); }) });
}
export function archiveNow(id) {
  if (!taskArchive(id)) return false;
  toast('Archived', { label: 'Undo', run: () => taskUnarchive(id) }); return true;
}
export function unarchiveNow(id) { if (taskUnarchive(id)) toast('Back in your plan'); }
export function restoreNow(id) { if (taskRestore(id)) toast(state().tasks[id]?.archived ? 'Brought back to the Archive' : 'Task brought back'); }
export function duplicateNow(id) {
  const nid = taskDuplicate(id); if (!nid) return null;
  toast('Duplicated', { label: 'Undo', run: () => taskDelete(nid) }); return nid;
}
export function rescheduleNow(id, date) {
  const t = state().tasks[id]; if (!t) return false; const was = keep(t);
  if (!taskReschedule(id, date)) return false;
  toast(`Moved to ${when(date)}`, { label: 'Undo', run: () => putBack(id, was) }); return true;
}
export function rescheduleSheet(id) {
  const t = state().tasks[id]; if (!t || !isOpen(t)) return; const T = today();
  const picks = [[T, 'Today'], [addDays(T, 1), 'Tomorrow'], [addDays(T, 2), 'In 2 days'], [addDays(T, 7), 'In a week']];
  openSheet({ title: 'Reschedule', body: `<p class="sm mute" style="margin-top:-4px">${esc(t.title)}${t.date ? ` · now ${esc(shortDate(t.date))}` : ' · in your Inbox'}</p><div class="row" style="gap:6px;margin:10px 0">${picks.map(([x, l]) => `<button type="button" class="btn sm" data-rs="${x}">${l}</button>`).join('')}</div><form id="rsf" novalidate>${field('Or pick a day', `<input class="input" type="date" name="date" value="${esc(t.date && t.date >= T ? t.date : addDays(T, 1))}" min="${T}" required>`)}</form>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="rsf">Move</button>',
    init: el => { const go = x => { closeSheet(true); rescheduleNow(id, x); };
      el.querySelectorAll('[data-rs]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); go(b.dataset.rs); }));
      el.querySelector('#rsf').onsubmit = e => { e.preventDefault(); const v = e.target.date.value; if (v) go(v); }; } });
}
function dropNow(id) {
  const T = today();
  update(st => { Object.assign(st.tasks[id], { dropped: true, status: 'dropped', main: false, second: false }); xpAdd(st.days[T] ||= newDay(T), 'mind', 2); });
  toast('Let go', { label: 'Undo', run: () => update(st => { Object.assign(st.tasks[id], { dropped: false, status: 'open' }); xpAdd(st.days[T] ||= newDay(T), 'mind', -2); }) });
}
/** The options sheet for one task, from Today or Plan. */
export function taskMenu(id) {
  const t = state().tasks[id]; if (!t || t.deleted) return; const T = today(), open = isOpen(t);
  const b = (m, label, cls = '') => `<button class="btn ${cls} block" data-m="${m}">${label}</button>`;
  openSheet({ title: t.title, body: `<div class="col">${open ? `${!t.main ? b('main', 'Make it the main priority') : ''}${!t.second ? b('second', 'Make it a secondary priority') : ''}${t.main || t.second ? b('none', 'Remove from priorities') : ''}${b('tomorrow', 'Move to tomorrow')}${b('reschedule', 'Reschedule\u2026')}` : ''}${b('edit', 'Edit all details')}${b('duplicate', 'Duplicate')}${open ? b('drop', 'Let it go', 'ghost') : ''}${t.archived ? b('unarchive', 'Take out of the Archive') : b('archive', 'Archive')}${b('delete', 'Delete\u2026', 'danger')}</div><p class="note">Changing priorities never deletes a task. Letting a task go or archiving it keeps it in your history. A deleted task can be brought back from Plan, Recently deleted.</p>`, init: el2 => {
    const act = { main: () => setRank(id, 'main', T), second: () => setRank(id, 'second', T), none: () => setRank(id, '', T),
      tomorrow: () => rescheduleNow(id, addDays(T, 1)), reschedule: () => rescheduleSheet(id), edit: () => taskForm({ id }), duplicate: () => duplicateNow(id),
      drop: () => dropNow(id), archive: () => archiveNow(id), unarchive: () => unarchiveNow(id), delete: () => confirmDelete(id) };
    el2.querySelectorAll('[data-m]').forEach(x => x.addEventListener('click', e => { e.stopPropagation(); closeSheet(true); act[x.dataset.m](); }));
  } });
}
