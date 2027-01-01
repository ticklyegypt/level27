// Add or edit a task. Required field: the title. Errors are shown beside the field, not in a pop-up.
import { state, update } from '../core/store.js';
import { today, addDays } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { field } from '../ui/components.js';
import { AREAS } from '../calc/xp.js';
import { newTask } from '../screens/shared.js';
export function taskForm({ id, main = false, date, project } = {}) {
  const S = state(), t = id ? S.tasks[id] : null, T = today();
  const d0 = t ? (t.date ?? '') : (date === null ? '' : date || T);
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  openSheet({ title: t ? 'Edit task' : main ? 'Main priority' : 'New task', body: `<form id="tf" novalidate class="col">
    ${field('Task', `<input class="input" name="title" required maxlength="140" value="${esc(t?.title || '')}" placeholder="What needs doing?" autofocus aria-describedby="tf-err"><small id="tf-err" class="err" hidden>Give the task a name.</small>`)}
    <div class="grid2">${field('Day', `<input class="input" type="date" name="date" value="${esc(d0)}">`, 'Leave empty to keep it in the Inbox')}${field('Area', `<select class="input" name="area">${Object.entries(AREAS).map(([k, l]) => opt(k, l, t?.area || 'mind')).join('')}</select>`)}</div>
    <div class="grid2">${field('Where', `<select class="input" name="space">${opt('personal', 'Personal', t?.space || 'personal')}${opt('work', S.settings.workName || 'Work', t?.space)}</select>`)}${field('Priority', `<select class="input" name="priority">${opt('normal', 'Normal', t?.priority || 'normal')}${opt('high', 'High', t?.priority)}${opt('low', 'Low', t?.priority)}</select>`)}</div>
    ${field('Project', `<select class="input" name="project">${opt('', 'None', t?.project || project || '')}${Object.entries(S.projects).map(([k, p]) => opt(k, p.name, t?.project || project || '')).join('')}</select>`)}
    ${field('Notes', `<textarea class="input" name="description" rows="3" maxlength="1000">${esc(t?.description || '')}</textarea>`)}
    <label class="row nowrap"><input type="checkbox" name="main" ${t?.main || main ? 'checked' : ''}><span>Main priority for its day</span></label>
    <div class="row" style="gap:6px"><button type="button" class="btn sm" data-d="${T}">Today</button><button type="button" class="btn sm" data-d="${addDays(T, 1)}">Tomorrow</button><button type="button" class="btn sm" data-d="">Inbox</button></div></form>`,
    foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="tf">${t ? 'Save' : 'Add task'}</button>`,
    init: el => {
      const f = el.querySelector('#tf');
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { f.date.value = b.dataset.d; });
      f.onsubmit = e => { e.preventDefault(); const title = f.title.value.trim(); const err = el.querySelector('#tf-err');
        if (!title) { err.hidden = false; f.title.setAttribute('aria-invalid', 'true'); f.title.focus(); return; }
        const o = { title, date: f.date.value || null, area: f.area.value, space: f.space.value, priority: f.priority.value, project: f.project.value, description: f.description.value.trim(), main: f.main.checked };
        if (t) update(st => { const x = st.tasks[id]; if (o.main) for (const [k, y] of Object.entries(st.tasks)) if (k !== id && y.main && y.date === o.date) y.main = false; Object.assign(x, o); if (o.date && !x.first) x.first = o.date; });
        else newTask(o);
        closeSheet(true); toast(t ? 'Saved' : o.date ? 'Task added' : 'Added to your Inbox'); };
    } });
}
