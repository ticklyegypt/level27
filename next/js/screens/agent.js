// V5 Personal Agent screen (preview only, sample data). Automations, approval queue, history, pause and emergency stop.
// Nothing here reaches outside this browser: every action changes only the sample records, and each change can be undone.
import { state, update } from '../core/store.js';
import { today, minsNow, niceDate, DOW } from '../core/time.js';
import { uid } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, banner, chip } from '../ui/components.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { applyDrafts } from '../intel/engine.js';
import * as A from '../agent/engine.js';

export const title = 'Personal Agent';
const STATUS = { waiting: ['Waiting for you', 'warn'], done: ['Done', 'ok'], failed: ['Failed', 'danger'], declined: ['Declined', ''], undone: ['Undone', ''], cancelled: ['Cancelled', ''], expired: ['Expired', ''] };
const when = ms => new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const ctx = () => ({ T: today(), mins: minsNow(), now: Date.now(), makeId: uid });

// Checks the automations. Called when the app opens and once a minute while it is open (demo and previews only).
export function agentTick() { let made = []; try { update(S => { made = A.tick(S, ctx()); }); } catch { /* store not open */ } return made; }

function steps(r) {
  return `<ul class="sm" style="margin:6px 0 0;padding-left:18px">${r.steps.map(s => `<li>${esc(s.summary)}${(s.notes || []).map(n => `<div class="xs mute">${esc(n)}</div>`).join('')}</li>`).join('')}</ul>`;
}
function picks(r) { // each change gets its own tick, all ticked, so you can leave some out
  const ops = r.steps.flatMap(st => st.ops); if (ops.length < 2) return steps(r);
  return `${steps(r)}<fieldset class="col" data-picks="${esc(r.id)}" style="border:0;padding:0;margin:6px 0 0;gap:4px"><legend class="xs mute">Changes to make</legend>${ops.map((o, i) => `<label class="row nowrap sm" style="gap:8px"><input type="checkbox" name="op" value="${i}" checked> ${esc(o.op === 'move_task' ? `Move "${state().tasks[o.id]?.title || 'a task'}" to today` : `Add "${o.title}"`)}</label>`).join('')}</fieldset>`;
}
function queueCard(S) {
  const q = A.queue(S);
  return card(`Waiting for you${q.length ? ` (${q.length})` : ''}`, q.length ? `<div class="list">${q.map(r => `<div class="item col" style="align-items:stretch" data-run="${esc(r.id)}">
    <div class="row nowrap"><b class="grow">${esc(r.name)}</b><span class="xs mute">${esc(when(r.at))}</span></div>${picks(r)}
    <p class="xs mute" style="margin:6px 0 0">Nothing changes until you approve. You can undo it afterwards.</p>
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn pri sm" data-act="ag-approve" data-id="${esc(r.id)}">${icon('check')} Approve</button><button class="btn ghost sm" data-act="ag-decline" data-id="${esc(r.id)}">Decline</button></div></div>`).join('')}</div>`
    : empty('check', 'Nothing waiting', 'Automations that would add or move tasks wait here for your approval.'), { icon: 'bell', id: 'ag-queue' });
}
function nextLine(a, S) {
  const n = A.nextRun(a, S, today(), minsNow());
  if (!n) return a.enabled ? 'Nothing coming up in the next two weeks.' : 'Off, so it won\u2019t run.';
  if (n.when === 'check') return `Checks ${n.time ? `from ${n.time} ` : ''}each day and runs when that happens.`;
  return `Next: ${n.date === today() ? 'today' : niceDate(n.date)} at ${n.time}.`;
}
function autosCard(S) {
  const xs = Object.values(S.automations || {}).sort((a, b) => a.created - b.created);
  const list = xs.length ? `<div class="list">${xs.map(a => `<div class="item col" style="align-items:stretch"><div class="row nowrap" style="gap:8px">
      <label class="row nowrap grow" style="gap:8px"><input type="checkbox" data-act="ag-toggle" data-id="${esc(a.id)}" ${a.enabled ? 'checked' : ''} aria-label="${esc(a.name)} on"><b>${esc(a.name)}</b></label>${chip(a.enabled ? 'On' : 'Off', a.enabled ? 'ok' : '')}</div>
      <p class="xs mute" style="margin:4px 0 0">${esc(A.describe(a))}</p><p class="xs" style="margin:2px 0 0">${esc(nextLine(a, S))}</p>
      <div class="row" style="gap:8px;margin-top:6px"><button class="btn sm ghost" data-act="ag-run" data-id="${esc(a.id)}">${icon('play')} Run now</button><button class="btn sm ghost" data-act="ag-edit" data-id="${esc(a.id)}">${icon('edit')} Edit</button></div></div>`).join('')}</div>`
    : empty('spark', 'No automations yet', 'Start from one of the ideas below, or build your own.');
  const ideas = `<p class="sm" style="margin:14px 0 6px"><b>Ideas</b></p><div class="row" style="gap:6px">${A.TEMPLATES.map((t, i) => `<button class="btn sm ghost" data-act="ag-template" data-i="${i}">${esc(t.name)}</button>`).join('')}</div>`;
  return card('Automations', `${list}<div class="row" style="margin-top:12px"><button class="btn pri" data-act="ag-new">${icon('plus')} New automation</button></div>${ideas}`, { icon: 'spark' });
}
let filter = 'all';
const FILTERS = [['all', 'All'], ['attention', 'Needs a look'], ['changes', 'Changed records']];
function historyCard(S) {
  const xs = A.history(S, 60).filter(r => filter === 'all' || (filter === 'attention' ? ['failed', 'expired', 'waiting'].includes(r.status) : r.undo?.length)).slice(0, 30);
  const canRoll = A.history(S, 200).some(r => r.status === 'done' && r.undo?.length && (r.finished || r.at) >= Date.now() - 864e5);
  const top = `<div class="row" style="gap:6px;margin-bottom:8px" role="group" aria-label="Show">${FILTERS.map(([k, l]) => `<button class="btn sm ${filter === k ? 'pri' : 'ghost'}" data-act="ag-filter" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}${canRoll ? '<button class="btn sm ghost" data-act="ag-rollback">Undo the last 24 hours</button>' : ''}</div>`;
  return card('History', top + (xs.length ? `<div class="list">${xs.map(r => { const [label, kind] = STATUS[r.status] || [r.status, ''], d = r.steps.find(s => s.drafts?.length);
    return `<div class="item col" style="align-items:stretch"><div class="row nowrap"><b class="grow">${esc(r.name)}</b>${chip(label, kind)}</div><p class="xs mute" style="margin:2px 0 0">${esc(when(r.at))}${r.manual ? ' \u00b7 run by hand' : ''}</p>${steps(r)}
      ${r.error ? `<p class="xs" style="color:var(--danger-ink,#A4161A)">${esc(r.error)}</p>` : ''}${(r.undoNotes || []).map(n => `<p class="xs mute">${esc(n)}</p>`).join('')}
      <div class="row" style="gap:8px;margin-top:6px">${r.status === 'done' && r.undo?.length ? `<button class="btn sm ghost" data-act="ag-undo" data-id="${esc(r.id)}">${icon('undo')} Undo</button>` : ''}${r.status === 'failed' ? `<button class="btn sm ghost" data-act="ag-retry" data-id="${esc(r.id)}">Try again</button>` : ''}${d && r.status === 'done' && !r.draftsDone ? `<button class="btn sm ghost" data-act="ag-drafts" data-id="${esc(r.id)}">Review ${d.drafts.length} draft${d.drafts.length === 1 ? '' : 's'}</button>` : ''}${r.draftsDone ? `<span class="xs mute">${esc(r.draftsDone)}</span>` : ''}</div></div>`; }).join('')}</div>`
    : empty('list', filter === 'all' ? 'Nothing has run yet' : 'Nothing here', 'Each run shows here with what it did, and an Undo when it changed something.')), { icon: 'list' });
}
function controls(S) {
  const ag = S.settings.agent || {};
  if (ag.stopped) return banner('alert', 'Emergency stop is on', 'Every automation is off and nothing runs. Turning the stop off leaves everything paused until you resume.', '<button class="btn sm" data-act="ag-clearstop">Turn the stop off</button>', 'danger');
  if (A.pausedNow(S, Date.now())) return banner('pause', 'Automations are paused', `${ag.until ? `Back on by itself ${when(ag.until)}. ` : ''}Nothing runs while paused. Missed daily runs are not made up.`, '<button class="btn pri sm" data-act="ag-resume">Resume</button>', 'warn');
  return `<div class="row" style="gap:8px;margin-bottom:12px"><button class="btn ghost" data-act="ag-pause">${icon('pause')} Pause all</button><button class="btn ghost" data-act="ag-pause24">Pause for 24 hours</button><button class="btn ghost" data-act="ag-stop" style="color:var(--danger-ink,#A4161A)">${icon('alert')} Emergency stop</button></div>`;
}
export function render(S) {
  S.automations ||= {}; S.agentRuns ||= {};
  return pageHead('Personal Agent', 'Preview of V5 \u00b7 sample data only', '<a class="btn ghost" href="#/you">' + icon('back') + ' You</a>')
    + banner('info', 'Preview', 'This runs on the sample data in this browser. It never sends, pays or contacts anyone, and anything that changes your records waits for your approval.')
    + controls(S) + `<div class="grid">${queueCard(S)}${autosCard(S)}${historyCard(S)}</div>`;
}

// ---- the builder ----
const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
function actionRow(a, i) {
  return `<fieldset class="col" data-step="${i}" style="border:1px solid var(--line,#DDE3EC);border-radius:12px;padding:10px;gap:8px"><legend class="xs">Action ${i + 1}</legend>
    <label class="field"><span>Do this</span><select class="input" name="type-${i}">${Object.entries(A.ACTIONS).map(([k, v]) => opt(k, v.label, a.type)).join('')}</select></label>
    <label class="field" data-for="create_task"><span>Task title</span><input class="input" name="title-${i}" maxlength="140" value="${esc(a.title || '')}"></label>
    <div class="row" data-for="create_task" style="gap:8px"><label class="field grow"><span>Area</span><select class="input" name="area-${i}">${A.AREAS.map(x => opt(x, x[0].toUpperCase() + x.slice(1), a.area || 'mind')).join('')}</select></label>
      <label class="field grow"><span>Days ahead</span><input class="input" type="number" min="0" max="30" name="days-${i}" value="${esc(a.in_days ?? 0)}"></label></div>
    <label class="field" data-for="remind"><span>Reminder text</span><input class="input" name="text-${i}" maxlength="200" value="${esc(a.text || '')}"></label>
    ${i > 0 ? `<button type="button" class="btn sm ghost" data-remove="${i}">Remove this action</button>` : ''}</fieldset>`;
}
function builderBody(a) {
  const t = a.trigger;
  return `<form id="ag-form" class="col" style="gap:10px" novalidate>
    <label class="field"><span>Name</span><input class="input" name="name" maxlength="80" value="${esc(a.name || '')}" placeholder="Morning briefing"></label>
    <label class="field"><span>When</span><select class="input" name="trigger">${Object.entries(A.TRIGGERS).map(([k, v]) => opt(k, v.label, t.type)).join('')}</select></label>
    <div class="row" style="gap:8px"><label class="field grow" data-t="weekly"><span>Day</span><select class="input" name="weekday">${DOW.map((d, i) => opt(i, d, t.weekday ?? 6)).join('')}</select></label>
      <label class="field grow" data-t="monthly"><span>Day of month</span><input class="input" type="number" min="1" max="28" name="monthday" value="${esc(t.monthday ?? 1)}"></label>
      <label class="field grow" data-t="daily weekly monthly overdue no_checkin"><span>Time (Cairo)</span><input class="input" type="time" name="time" value="${esc(t.time || '08:00')}"></label>
      <label class="field grow" data-t="money_low"><span>Amount (EGP)</span><input class="input" type="number" min="1" name="amount" value="${esc(t.amount ?? 1000)}"></label></div>
    <label class="field" data-t="daily weekly monthly overdue no_checkin"><span>On which days</span><select class="input" name="condition">${Object.entries(A.CONDITIONS).map(([k, v]) => opt(k, v, a.condition || 'any')).join('')}</select></label>
    <div class="col" id="ag-steps" style="gap:8px">${a.actions.map(actionRow).join('')}</div>
    <button type="button" class="btn sm ghost" id="ag-addstep">${icon('plus')} Add an action</button>
    <fieldset class="col" style="gap:6px;border:0;padding:0"><legend class="sm"><b>Permission</b></legend>
      <label class="row nowrap sm" style="gap:8px"><input type="radio" name="mode" value="ask" ${a.mode !== 'auto' ? 'checked' : ''}> Ask me before it adds or changes anything</label>
      <label class="row nowrap sm" style="gap:8px"><input type="radio" name="mode" value="auto" ${a.mode === 'auto' ? 'checked' : ''}> Run without asking (only for briefings, reminders, drafts and adding tasks)</label></fieldset>
    <div class="err" role="alert" hidden></div><div id="ag-dry" class="sm mute"></div></form>`;
}
function readForm(f, base) {
  const e = f.elements, v = n => e.namedItem(n)?.value ?? '';
  const type = v('trigger'), trigger = { type };
  if (A.TRIGGERS[type].params.includes('time')) trigger.time = v('time');
  if (type === 'weekly') trigger.weekday = +v('weekday');
  if (type === 'monthly') trigger.monthday = +v('monthday');
  if (type === 'money_low') trigger.amount = +v('amount');
  const actions = [...f.querySelectorAll('[data-step]')].map(fs => { const i = fs.dataset.step, a = { type: v('type-' + i) };
    if (a.type === 'create_task') Object.assign(a, { title: v('title-' + i).trim(), area: v('area-' + i), in_days: +v('days-' + i) });
    if (a.type === 'remind') a.text = v('text-' + i).trim(); return a; });
  return { ...base, name: v('name').trim(), trigger, actions, condition: type === 'money_low' ? 'any' : v('condition') || 'any', mode: f.querySelector('[name=mode]:checked')?.value || 'ask' };
}
function showFields(f) {
  const type = f.elements.namedItem('trigger').value;
  f.querySelectorAll('[data-t]').forEach(el => { el.hidden = !el.dataset.t.split(' ').includes(type); });
  f.querySelectorAll('[data-step]').forEach(fs => { const at = fs.querySelector('select').value; fs.querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== at; }); });
  const moves = [...f.querySelectorAll('[data-step] select')].some(s => A.riskOf({ type: s.value }) === 'changes'), auto = f.querySelector('[name=mode][value=auto]');
  auto.disabled = moves; if (moves) f.querySelector('[name=mode][value=ask]').checked = true;
}
export function openBuilder(a) {
  openSheet({ title: a.id ? 'Edit automation' : 'New automation', wide: true, body: builderBody(a), foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn ghost" id="ag-dryrun">Try it now</button><button class="btn pri" id="ag-save">Save</button>`,
    init: el => {
      const f = el.querySelector('#ag-form'); showFields(f); f.onchange = () => showFields(f);
      f.onclick = e => { const r = e.target.closest('[data-remove]'); if (r) { const cur = readForm(f, a); cur.actions.splice(+r.dataset.remove, 1); openBuilder(cur); } };
      el.querySelector('#ag-dryrun').onclick = () => { const cur = readForm(f, a), out = el.querySelector('#ag-dry'); const p = A.validate(cur); if (p.length) { out.textContent = p.join(' '); return; }
        out.innerHTML = '<b>If it ran now:</b> ' + esc(A.dryRun(state(), cur, today()).map(x => x.summary).join(' ')) + ' <span class="xs">Nothing was changed.</span>'; };
      el.querySelector('#ag-addstep').onclick = () => { const cur = readForm(f, a); if (cur.actions.length >= 5) return; cur.actions.push({ type: 'briefing' }); openBuilder(cur); };
      el.querySelector('#ag-save').onclick = () => { const cur = readForm(f, a); let res; update(S => { res = A.saveAutomation(S, cur, { now: Date.now(), makeId: uid }); });
        if (!res.ok) { const er = f.querySelector('.err'); er.hidden = false; er.textContent = res.problems.join(' '); return; }
        closeSheet(true); toast(a.id ? 'Automation saved' : 'Automation added'); rerender(); };
    } });
}
function rerender() { dispatchEvent(new Event('hashchange')); }
function confirmSheet(titleText, body, label, fn, danger = false) {
  openSheet({ title: titleText, body: `<p class="sm">${body}</p>`, foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'pri'}" id="ag-yes">${esc(label)}</button>`,
    init: el => { el.querySelector('#ag-yes').onclick = () => { fn(); closeSheet(true); rerender(); }; } });
}

export function bind() { }
export const actions = {
  'ag-new': () => openBuilder({ name: '', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }], mode: 'ask' }),
  'ag-template': el => openBuilder(structuredClone({ ...A.TEMPLATES[+el.dataset.i], mode: 'ask' })),
  'ag-edit': el => openBuilder(structuredClone(state().automations[el.dataset.id])),
  'ag-toggle': el => { update(S => { A.setEnabled(S, el.dataset.id, el.checked, Date.now()); }); toast(el.checked ? 'Turned on' : 'Turned off'); rerender(); },
  'ag-run': el => { let r; update(S => { r = A.runNow(S, el.dataset.id, ctx()); }); toast(r?.status === 'waiting' ? 'Waiting for your approval' : r?.status === 'done' ? 'Done' : 'Could not run'); rerender(); },
  'ag-approve': el => { const fs = [...document.querySelectorAll('[data-picks]')].find(x => x.dataset.picks === el.dataset.id), only = fs ? [...fs.querySelectorAll('[name=op]:checked')].map(x => +x.value) : null;
    if (only && !only.length) { toast('Tick at least one change, or Decline'); return; } let res; update(S => { res = A.approve(S, el.dataset.id, { ...ctx(), only }); }); toast(res.ok ? 'Approved and done. You can undo it in History.' : (res.why || res.run?.error || 'It did not run.')); rerender(); },
  'ag-decline': el => { update(S => { A.decline(S, el.dataset.id, Date.now()); }); toast('Declined. Nothing changed.'); rerender(); },
  'ag-undo': el => { let res; update(S => { res = A.undo(S, el.dataset.id, Date.now()); }); toast(res.ok ? (res.notes.length ? 'Undone, with notes in History' : 'Undone') : 'Nothing to undo'); rerender(); },
  'ag-retry': el => { let r; update(S => { r = A.retry(S, el.dataset.id, ctx()); }); toast(r ? (r.status === 'waiting' ? 'Waiting for your approval' : 'Done') : 'Could not try again'); rerender(); },
  'ag-pause24': () => { update(S => { A.pauseFor(S, 24, Date.now()); }); toast('Paused for 24 hours'); rerender(); },
  'ag-filter': el => { filter = el.dataset.f; rerender(); },
  'ag-rollback': () => confirmSheet('Undo the last 24 hours?', 'Every change the automations made in the last 24 hours is undone, newest first. Tasks they added are marked dropped, not deleted, and anything you changed since is left as you have it.', 'Undo them', () => { let r; update(S => { r = A.rollbackSince(S, Date.now() - 864e5, Date.now()); }); toast(`${r.undone} run${r.undone === 1 ? '' : 's'} undone`); }),
  'ag-pause': () => { update(S => { A.setPaused(S, true, Date.now()); }); toast('Paused'); rerender(); },
  'ag-resume': () => { update(S => { A.setPaused(S, false, Date.now()); S.settings.agent.until = null; }); toast('Resumed'); rerender(); },
  'ag-stop': () => confirmSheet('Emergency stop?', 'This switches every automation off and cancels everything waiting for approval. Nothing already done is changed, and each run keeps its Undo.', 'Stop everything', () => { let r; update(S => { r = A.emergencyStop(S, Date.now()); }); toast(`Stopped: ${r.off} switched off, ${r.cancelled} cancelled`); }, true),
  'ag-clearstop': () => { update(S => { A.clearStop(S, Date.now()); }); toast('Stop turned off. Still paused.'); rerender(); },
  'ag-drafts': el => { const r = state().agentRuns[el.dataset.id], d = r.steps.find(s => s.drafts?.length).drafts;
    openSheet({ title: 'Add these drafts to your plan?', body: `<form id="ag-d" class="col" style="gap:6px">${d.map(x => `<label class="row nowrap sm" style="gap:8px"><input type="checkbox" name="pick" value="${esc(x.id)}"> ${esc(x.title)}, ${esc(niceDate(x.date))}${x.type === 'move_task' ? ' (moved)' : ''}</label>`).join('')}</form><p class="xs mute">Nothing is ticked for you. Only what you tick is added.</p>`,
      foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn pri" id="ag-dyes">Add ticked</button>',
      init: s => { s.querySelector('#ag-dyes').onclick = () => { const picked = [...s.querySelectorAll('[name=pick]:checked')].map(x => x.value); if (!picked.length) { toast('Tick at least one'); return; }
        let k = 0; update(S => { k = applyDrafts(S, d, picked, today(), uid); S.agentRuns[r.id].draftsDone = `${k} added to your plan.`; }); closeSheet(true); toast(`${k} added`); rerender(); }; } }); },
};
