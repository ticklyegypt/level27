// Add or edit a task: every field of a task in one form. Required: the title. Errors are shown beside the field.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { field } from '../ui/components.js';
import { AREAS } from '../calc/xp.js';
import { STATUS } from '../calc/plan.js';
import { newTask, setRank, xpAdd, newDay } from '../screens/shared.js';
import { confirmDelete } from './taskmenu.js';
export function taskForm({ id, main = false, second = false, date, project, space } = {}) {
  const S = state(), t = id ? S.tasks[id] : null, T = today(); if (id && (!t || t.deleted)) return;
  const d0 = t ? (t.date ?? '') : (date === null ? '' : date || T);
  const rank0 = t ? (t.main ? 'main' : t.second ? 'second' : '') : main ? 'main' : second ? 'second' : '';
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  openSheet({ title: t ? 'Edit task' : main ? 'Main priority' : 'New task', wide: true, body: `<form id="tf" novalidate class="col">
    ${field('Task', `<input class="input" name="title" required maxlength="140" value="${esc(t?.title || '')}" placeholder="What needs doing?" autofocus aria-describedby="tf-err"><small id="tf-err" class="err" hidden>Give the task a name.</small>`)}
    ${field('Notes', `<textarea class="input" name="description" rows="2" maxlength="1000" placeholder="Details, links, the first step">${esc(t?.description || '')}</textarea>`)}
    <div class="grid2">${field('Due day', `<input class="input" type="date" name="date" value="${esc(d0)}">`, 'Empty keeps it in the Inbox')}${field('Reminder time', `<input class="input" type="time" name="reminder" value="${esc(t?.reminder || t?.parkedReminder?.reminder || '')}">`, 'Empty: no reminder')}</div>
    ${field('Reminder day', `<input class="input" type="date" name="remindOn" value="${esc(t?.remindOn || t?.parkedReminder?.remindOn || '')}">`, 'Empty: on its due day. Needed for a task with no due day.')}
    <div class="row" style="gap:6px;margin-top:-4px"><button type="button" class="btn sm" data-d="${T}">Today</button><button type="button" class="btn sm" data-d="${addDays(T, 1)}">Tomorrow</button><button type="button" class="btn sm" data-d="${addDays(T, 7)}">In a week</button><button type="button" class="btn sm" data-d="">Inbox</button></div>
    <small class="err" id="tf-rerr" hidden>Pick a reminder day, or give the task a due day.</small>
    <div class="grid2">${field('Where', `<select class="input" name="space">${opt('personal', 'Personal', t?.space || space || 'personal')}${opt('work', S.settings.workName || 'Work', t?.space || space)}</select>`)}${field('Category', `<select class="input" name="area">${Object.entries(AREAS).map(([k, l]) => opt(k, l, t?.area || ((t?.space || space) === 'work' ? 'career' : 'mind'))).join('')}</select>`)}</div>
    <div class="grid2">${field('Priority', `<select class="input" name="priority">${opt('high', 'High', t?.priority)}${opt('normal', 'Normal', t?.priority || 'normal')}${opt('low', 'Low', t?.priority)}</select>`)}${field('Status', `<select class="input" name="status">${STATUS.map(([k, l]) => opt(k, l, t ? (t.dropped ? 'dropped' : t.done ? 'done' : t.status || 'open') : 'open')).join('')}</select>`)}</div>
    <div class="grid2">${field('Project', `<select class="input" name="project">${opt('', 'None', t?.project || project || '')}${Object.entries(S.projects).map(([k, p]) => opt(k, p.name, t?.project || project || '')).join('')}</select>`)}${field('Done on', `<input class="input" type="date" name="doneDate" value="${esc(t?.doneDate || '')}" ${t?.done ? '' : 'disabled'}>`, 'Filled in when you tick it')}</div>
    ${field('Today\u2019s priorities', `<select class="input" name="rank">${opt('', 'Not a priority', rank0)}${opt('main', 'Main priority', rank0)}${opt('second', 'Secondary priority', rank0)}</select>`, 'For its due day. One main and two secondary a day.')}
    </form>`,
    foot: `${t ? '<button class="btn danger" type="button" data-del>Delete</button>' : ''}<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="tf">${t ? 'Save' : 'Add task'}</button>`,
    init: el => {
      const f = el.querySelector('#tf');
      el.querySelector('[data-del]')?.addEventListener('click', e => { e.stopPropagation(); closeSheet(true); confirmDelete(id); });
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { f.date.value = b.dataset.d; });
      f.status.onchange = () => { f.doneDate.disabled = f.status.value !== 'done'; if (f.status.value === 'done' && !f.doneDate.value) f.doneDate.value = T; };
      f.onsubmit = e => { e.preventDefault(); const title = f.title.value.trim(), err = el.querySelector('#tf-err'), rerr = el.querySelector('#tf-rerr');
        err.hidden = rerr.hidden = true; rerr.textContent = 'Pick a reminder day, or give the task a due day.';
        if (!title) { err.hidden = false; f.title.setAttribute('aria-invalid', 'true'); f.title.focus(); return; }
        if (f.reminder.value && !f.date.value && !f.remindOn.value) { rerr.hidden = false; f.remindOn.focus(); return; }
        if (f.remindOn.value && !f.reminder.value) { rerr.textContent = 'Pick a reminder time too.'; rerr.hidden = false; f.reminder.focus(); return; }
        const status = f.status.value, rank = f.rank.value, date = f.date.value || null;
        const o = { title, date, area: f.area.value, space: f.space.value, priority: f.priority.value, project: f.project.value, description: f.description.value.trim(), reminder: f.reminder.value, remindOn: f.reminder.value ? f.remindOn.value : '', status };
        if (t) {
          update(st => { const x = st.tasks[id], wasDone = x.done; Object.assign(x, o); if (date && !x.first) x.first = date; if (!date) x.first = null;
            if (x.reminder !== t.reminder || x.date !== t.date || x.remindOn !== t.remindOn) x.reminded = null;
            x.dropped = status === 'dropped';
            if (status === 'done') { x.done = true; x.doneDate = f.doneDate.value || x.doneDate || T; x.doneAt ||= Date.now(); if (!wasDone) xpAdd(st.days[x.doneDate] ||= newDay(x.doneDate), x.area || 'mind', 10); }
            else { if (wasDone) { const d = st.days[t.doneDate]; if (d) xpAdd(d, t.area || 'mind', -10); } x.done = false; x.doneDate = null; x.doneAt = null; }
            if (x.archived) { x.parkedReminder = x.reminder ? { reminder: x.reminder, remindOn: x.remindOn } : null; x.reminder = ''; x.remindOn = ''; if (!x.parkedRank && (x.main || x.second)) x.parkedRank = x.main ? 'main' : 'second'; x.main = false; x.second = false; }
            if (!rank) { x.main = false; x.second = false; } });
          if (rank && !t.archived && status !== 'done' && status !== 'dropped' && rank !== (t.main ? 'main' : t.second ? 'second' : '')) setRank(id, rank, date || T);
        } else newTask({ ...o, main: rank === 'main', second: rank === 'second' });
        closeSheet(true); toast(t ? 'Saved' : date ? `Added for ${date === T ? 'today' : niceDate(date)}` : 'Added to your Inbox'); };
    } });
}
