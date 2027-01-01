// V5 Personal Agent: automations that you set up, run on a schedule or when something happens, and never act
// without your say-so on anything that changes your records. Everything here is deterministic and works on the
// state object you pass in; the screen wraps each call in the store's update().
//
// Rules this file keeps:
// - Actions that only write a note inside the run (briefing, reminder, draft plan) can run by themselves.
// - Adding a task can run by itself only if you set that automation to "Run without asking".
// - Anything that changes an existing record (moving tasks) always waits in the approval queue.
// - Every change records how to undo it. Undo never deletes: a task the agent added is marked dropped.
// - If a step fails, the steps before it in that run are undone, so a run is all or nothing.
// - Pause stops all runs. Emergency stop also switches every automation off and cancels waiting approvals.
// - Missed slots are not made up: a daily run missed yesterday is skipped; a weekly or monthly one runs once, late.
import { addDays, dow, monthKey, DOW } from '../core/time.js';
import { answer } from '../intel/engine.js';
import { monthMoney, moneyLeft } from '../calc/money.js';

export const TRIGGERS = {
  daily: { label: 'Every day', params: ['time'] },
  weekly: { label: 'Every week', params: ['weekday', 'time'] },
  monthly: { label: 'Every month', params: ['monthday', 'time'] },
  overdue: { label: 'When a task is past its day', params: ['time'] },
  no_checkin: { label: 'When the evening check-in is not done', params: ['time'] },
  money_low: { label: 'When money left falls below an amount', params: ['amount'] },
};
// risk: none = writes only inside the run; adds = adds a new record; changes = changes a record you already have.
export const ACTIONS = {
  briefing: { label: 'Write a briefing for today', risk: 'none' },
  remind: { label: 'Show a reminder', risk: 'none', params: ['text'] },
  draft_plan: { label: 'Draft a plan for the week', risk: 'none' },
  create_task: { label: 'Add a task', risk: 'adds', params: ['title', 'area', 'in_days'] },
  move_overdue: { label: 'Move past-due tasks to today', risk: 'changes' },
};
export const AREAS = ['body', 'mind', 'career', 'money', 'faith', 'home'];
export const TEMPLATES = [
  { name: 'Morning briefing', trigger: { type: 'daily', time: '08:00' }, actions: [{ type: 'briefing' }] },
  { name: 'Plan the week on Saturday', trigger: { type: 'weekly', weekday: 6, time: '10:00' }, actions: [{ type: 'draft_plan' }] },
  { name: 'Weekly review task', trigger: { type: 'weekly', weekday: 5, time: '18:00' }, actions: [{ type: 'create_task', title: 'Weekly review', area: 'mind', in_days: 0 }] },
  { name: 'Past-due sweep', trigger: { type: 'overdue', time: '09:00' }, actions: [{ type: 'move_overdue' }] },
  { name: 'Check-in nudge', trigger: { type: 'no_checkin', time: '21:30' }, actions: [{ type: 'remind', text: 'Your evening check-in is still open.' }] },
  { name: 'Money running low', trigger: { type: 'money_low', amount: 1000 }, actions: [{ type: 'remind', text: 'Money left this month is below your limit.' }] },
];
const MAX_AUTOMATIONS = 30, MAX_ACTIONS = 5, APPROVAL_DAYS = 7;
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
const toMins = s => +s.slice(0, 2) * 60 + +s.slice(3);
const isOpen = t => t && !t.done && t.status !== 'dropped';
const agentOf = S => (S.settings.agent ||= { paused: false, stopped: false });

export const riskOf = a => ACTIONS[a.type]?.risk || 'changes';
export const needsApproval = auto => auto.mode !== 'auto' || auto.actions.some(a => riskOf(a) === 'changes');

// Checks an automation before it is saved. Returns a list of problems in plain words; empty means it can be saved.
export function validate(auto, S) {
  const p = [], t = auto?.trigger || {};
  if (!String(auto?.name || '').trim()) p.push('Give it a name.');
  if (!TRIGGERS[t.type]) p.push('Pick when it runs.');
  if (TRIGGERS[t.type]?.params.includes('time') && !isTime(t.time)) p.push('Pick a time.');
  if (t.type === 'weekly' && !(Number.isInteger(t.weekday) && t.weekday >= 0 && t.weekday <= 6)) p.push('Pick a day of the week.');
  if (t.type === 'monthly' && !(Number.isInteger(t.monthday) && t.monthday >= 1 && t.monthday <= 28)) p.push('Pick a day from 1 to 28.');
  if (t.type === 'money_low' && !(+t.amount > 0)) p.push('Set an amount above 0.');
  const acts = auto?.actions || [];
  if (!acts.length) p.push('Add at least one action.');
  if (acts.length > MAX_ACTIONS) p.push(`Use ${MAX_ACTIONS} actions at most.`);
  for (const a of acts) {
    if (!ACTIONS[a.type]) { p.push('One action is not known.'); continue; }
    if (a.type === 'create_task' && !String(a.title || '').trim()) p.push('Give the task a title.');
    if (a.type === 'create_task' && !(Number.isInteger(+a.in_days) && +a.in_days >= 0 && +a.in_days <= 30)) p.push('Set the task day from 0 to 30 days ahead.');
    if (a.type === 'remind' && !String(a.text || '').trim()) p.push('Write the reminder text.');
  }
  if (auto?.mode === 'auto' && acts.some(a => riskOf(a) === 'changes')) p.push('Moving tasks always asks first, so this one cannot run without asking.');
  if (S && !S.automations?.[auto?.id] && Object.keys(S.automations || {}).length >= MAX_AUTOMATIONS) p.push(`You can have ${MAX_AUTOMATIONS} automations.`);
  return p;
}

export function saveAutomation(S, auto, { now, makeId }) {
  S.automations ||= {}; const problems = validate(auto, S); if (problems.length) return { ok: false, problems };
  const id = auto.id || makeId(), old = S.automations[id];
  S.automations[id] = { id, name: String(auto.name).trim().slice(0, 80), trigger: { ...auto.trigger }, actions: auto.actions.map(a => ({ ...a, in_days: a.in_days != null ? +a.in_days : undefined })),
    mode: auto.mode === 'auto' ? 'auto' : 'ask', enabled: auto.enabled !== false, created: old?.created || now, updated: now, last: old?.last || null };
  return { ok: true, id };
}
export const setEnabled = (S, id, on, now) => { const a = S.automations[id]; if (a) { a.enabled = !!on; a.updated = now; } return !!a; };

// The slot a trigger stands for at this moment, or null if it is not due. A slot is fired once.
export function slotFor(auto, S, T, mins) {
  const t = auto.trigger, at = t.time ? toMins(t.time) : 0;
  if (t.type === 'daily') return mins >= at ? 'd' + T : null; // a missed day is not made up later
  if (t.type === 'weekly') { let d = addDays(T, -((dow(T) - t.weekday + 7) % 7)); if (d === T && mins < at) d = addDays(d, -7); return 'w' + d; }
  if (t.type === 'monthly') { const mk = monthKey(T), here = `${mk}-${String(t.monthday).padStart(2, '0')}`; return here < T || (here === T && mins >= at) ? 'm' + here : null; }
  if (t.type === 'overdue') return mins >= at && Object.values(S.tasks || {}).some(x => isOpen(x) && x.date && x.date < T) ? 'o' + T : null;
  if (t.type === 'no_checkin') return mins >= at && !S.days?.[T]?.checked ? 'c' + T : null;
  if (t.type === 'money_low') { const mm = monthMoney(S, monthKey(T)); if (!mm.total) return null; return moneyLeft(mm).value < +t.amount ? 'l' + monthKey(T) : null; }
  return null;
}

// Works out what each action would do now, without changing anything.
function prepare(S, a, T) {
  if (a.type === 'briefing') {
    const r = answer(S, { query: 'What should I do first today?' }, T), open = Object.values(S.tasks || {}).filter(x => isOpen(x) && x.date === T).length;
    const late = Object.values(S.tasks || {}).filter(x => isOpen(x) && x.date && x.date < T).length;
    return { type: a.type, summary: `${DOW[dow(T)]}: ${open} task${open === 1 ? '' : 's'} for today${late ? `, ${late} past its day` : ''}. ${r.response.answer}`, evidence: r.bundle.map(b => b.source_id), ops: [] };
  }
  if (a.type === 'remind') return { type: a.type, summary: String(a.text).slice(0, 200), ops: [] };
  if (a.type === 'draft_plan') { const r = answer(S, { query: 'Plan my next week' }, T); return { type: a.type, summary: r.response.answer, drafts: r.response.draft_actions, ops: [] }; }
  if (a.type === 'create_task') { const date = addDays(T, +a.in_days || 0); return { type: a.type, summary: `Add "${a.title}" for ${date}.`, ops: [{ op: 'add_task', title: String(a.title).trim().slice(0, 140), area: AREAS.includes(a.area) ? a.area : 'mind', date }] }; }
  if (a.type === 'move_overdue') {
    const late = Object.entries(S.tasks || {}).filter(([, x]) => isOpen(x) && x.date && x.date < T).slice(0, 20);
    return { type: a.type, summary: late.length ? `Move ${late.length} past-due task${late.length === 1 ? '' : 's'} to today: ${late.map(([, x]) => x.title).join(', ')}.` : 'No task is past its day now.', ops: late.map(([id, x]) => ({ op: 'move_task', id, from: x.date, to: T })) };
  }
  throw new Error('Unknown action');
}

// Applies a run's steps. All or nothing: on any failure the steps already applied are undone.
function execute(S, run, { now, makeId, fail }) {
  const undo = [];
  try {
    for (const step of run.steps) for (const o of step.ops) {
      if (fail?.(o)) throw new Error('Test failure');
      if (o.op === 'add_task') { const id = makeId(); S.tasks[id] = { title: o.title, description: '', space: o.area === 'career' ? 'work' : 'personal', area: o.area, date: o.date, first: o.date, created: now, main: false, second: false, done: false, priority: 'normal', status: 'open', source: 'agent', agentRun: run.id }; undo.push({ op: 'drop_task', id }); }
      else if (o.op === 'move_task') { const t = S.tasks[o.id]; if (!isOpen(t) || t.date !== o.from) { step.notes = [...(step.notes || []), `"${t?.title || 'A task'}" changed since, so it was left as is.`]; continue; } t.date = o.to; undo.push({ op: 'move_back', id: o.id, from: o.to, to: o.from }); }
    }
  } catch (e) {
    revert(S, undo); run.status = 'failed'; run.error = 'A step failed, so nothing in this run was kept. You can try it again.'; run.finished = now; return run;
  }
  run.undo = undo; run.status = 'done'; run.finished = now; return run;
}
function revert(S, undo) {
  const notes = [];
  for (const u of [...undo].reverse()) {
    const t = S.tasks[u.id];
    if (u.op === 'drop_task') { if (t && !t.done) { t.status = 'dropped'; t.dropped = true; } else notes.push(`"${t?.title || 'A task'}" was already done, so it was kept.`); }
    if (u.op === 'move_back') { if (t && isOpen(t) && t.date === u.from) t.date = u.to; else notes.push(`"${t?.title || 'A task'}" changed since, so it was left as is.`); }
  }
  return notes;
}

// Checks every automation and starts the runs that are due. Returns the new runs.
export function tick(S, { T, mins, now, makeId }) {
  S.automations ||= {}; S.agentRuns ||= {};
  const ag = agentOf(S), made = [];
  for (const r of Object.values(S.agentRuns)) if (r.status === 'waiting' && now - r.at > APPROVAL_DAYS * 864e5) { r.status = 'expired'; r.finished = now; }
  if (ag.paused || ag.stopped) return made;
  for (const auto of Object.values(S.automations)) {
    if (!auto.enabled) continue;
    const slot = slotFor(auto, S, T, mins);
    if (!slot || auto.last === slot) continue;
    auto.last = slot;
    let steps; try { steps = auto.actions.map(a => prepare(S, a, T)); } catch { steps = null; }
    const run = { id: makeId(), automation: auto.id, name: auto.name, at: now, slot, date: T, steps: steps || [], status: 'waiting' };
    if (!steps) { run.status = 'failed'; run.error = 'This automation could not be prepared.'; run.finished = now; }
    else if (!steps.some(s => s.ops.length)) { run.status = 'done'; run.finished = now; run.undo = []; }
    else if (!needsApproval(auto)) execute(S, run, { now, makeId });
    S.agentRuns[run.id] = run; made.push(run);
  }
  return made;
}

// Runs one automation now, by hand. It still waits for approval where it would on a schedule.
export function runNow(S, id, { T, now, makeId }) {
  const auto = S.automations[id]; if (!auto) return null;
  const run = { id: makeId(), automation: id, name: auto.name, at: now, slot: 'manual', date: T, steps: auto.actions.map(a => prepare(S, a, T)), status: 'waiting', manual: true };
  if (!run.steps.some(s => s.ops.length)) { run.status = 'done'; run.finished = now; run.undo = []; }
  else if (!needsApproval(auto)) execute(S, run, { now, makeId });
  S.agentRuns[run.id] = run; return run;
}

export function approve(S, runId, { T, now, makeId, fail }) {
  const run = S.agentRuns?.[runId], ag = agentOf(S);
  if (!run || run.status !== 'waiting') return { ok: false, why: 'This is no longer waiting.' };
  if (ag.stopped) return { ok: false, why: 'Emergency stop is on. Turn it off first.' };
  // Prepare again, so what you approve matches your records now, not when the run was queued.
  const auto = S.automations[run.automation];
  if (auto) run.steps = auto.actions.map(a => prepare(S, a, T)).map((s, i) => ({ ...s, drafts: run.steps[i]?.drafts ?? s.drafts }));
  run.approved = now; execute(S, run, { now, makeId, fail });
  return { ok: run.status === 'done', run };
}
export function decline(S, runId, now) { const run = S.agentRuns?.[runId]; if (!run || run.status !== 'waiting') return false; run.status = 'declined'; run.finished = now; return true; }
export function undo(S, runId, now) {
  const run = S.agentRuns?.[runId]; if (!run || run.status !== 'done' || !run.undo?.length) return { ok: false, notes: [] };
  const notes = revert(S, run.undo); run.status = 'undone'; run.undoneAt = now; run.undoNotes = notes; return { ok: true, notes };
}
export function retry(S, runId, ctx) {
  const run = S.agentRuns?.[runId]; if (!run || run.status !== 'failed' || !S.automations[run.automation]) return null;
  run.retried = true; return runNow(S, run.automation, ctx);
}
export function setPaused(S, on, now) { const ag = agentOf(S); ag.paused = !!on; ag.changed = now; }
export function emergencyStop(S, now) {
  const ag = agentOf(S); ag.stopped = true; ag.paused = true; ag.changed = now; let off = 0, cancelled = 0;
  for (const a of Object.values(S.automations || {})) if (a.enabled) { a.enabled = false; a.updated = now; off++; }
  for (const r of Object.values(S.agentRuns || {})) if (r.status === 'waiting') { r.status = 'cancelled'; r.finished = now; cancelled++; }
  return { off, cancelled };
}
export function clearStop(S, now) { const ag = agentOf(S); ag.stopped = false; ag.changed = now; } // stays paused until you resume

export const queue = S => Object.values(S.agentRuns || {}).filter(r => r.status === 'waiting').sort((a, b) => b.at - a.at);
export const history = (S, n = 50) => Object.values(S.agentRuns || {}).sort((a, b) => b.at - a.at).slice(0, n);
export function describe(auto) {
  const t = auto.trigger, tm = t.time ? ` at ${t.time}` : '';
  const when = { daily: `Every day${tm}`, weekly: `Every ${DOW[t.weekday]}${tm}`, monthly: `On day ${t.monthday} of each month${tm}`, overdue: `When a task is past its day, checked from ${t.time}`, no_checkin: `If the evening check-in isn't done by ${t.time}`, money_low: `When money left falls below ${t.amount} EGP` }[t.type] || '';
  return `${when}: ${auto.actions.map(a => ACTIONS[a.type]?.label.toLowerCase()).join(', then ')}. ${needsApproval(auto) ? 'Asks you first.' : 'Runs without asking.'}`;
}
