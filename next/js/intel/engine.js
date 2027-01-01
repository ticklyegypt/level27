// V3 Personal Intelligence: the deterministic engine. It works out what a question asks, reads only the records
// the question may see, computes every number with the app's own verified functions (money.js, reports.js, plan.js),
// and writes the answer from those numbers. No model is needed; a model, when one is allowed, may only reword this.
import { addDays, diffDays, dow, monthKey, prevMonth, nextMonth, daysInMonth, niceDate, monthName } from '../core/time.js';
import { fmt, egp, plural, sum } from '../core/format.js';
import { monthMoney, catOf, goalBalance, goalPlan, spendsIn } from '../calc/money.js';
import { isOpen, waited, projectProgress } from '../calc/plan.js';
import { periodReport } from '../calc/reports.js';
import { pathState, pathSteps, TRACKS } from '../calc/legacy-career.js';
import { FIELD_BY_ID, fieldProgress, STEPS, stepDone } from '../calc/career-prep.js';
import { bundleItem, checkRequest, cleanResponse } from './contracts.js';

// ---- periods. Weeks run Saturday to Friday, like the Friday review. ----
export const weekStart = T => addDays(T, -((dow(T) + 1) % 7));
export function periodFor(kind, T) {
  const ws = weekStart(T), mk = monthKey(T), pm = prevMonth(mk);
  switch (kind) {
    case 'today': return { kind, from: T, to: T, label: 'today' };
    case 'yesterday': return { kind, from: addDays(T, -1), to: addDays(T, -1), label: 'yesterday' };
    case 'this_week': return { kind, from: ws, to: T, label: 'this week so far' };
    case 'last_week': return { kind, from: addDays(ws, -7), to: addDays(ws, -1), label: 'last week' };
    case 'next_week': return { kind, from: addDays(ws, 7), to: addDays(ws, 13), label: 'next week' };
    case 'last_month': return { kind, from: pm + '-01', to: pm + '-' + String(daysInMonth(pm)).padStart(2, '0'), label: monthName(pm) };
    default: return { kind: 'this_month', from: mk + '-01', to: T, label: monthName(mk) + ' so far' };
  }
}
export function periodFromText(q, fallback) {
  if (/\blast month\b|previous month/.test(q)) return 'last_month';
  if (/\bnext week\b|coming week/.test(q)) return 'next_week';
  if (/\blast week\b|previous week/.test(q)) return 'last_week';
  if (/\bthis month\b|\bmonth\b/.test(q)) return 'this_month';
  if (/\bthis week\b|\bweek\b/.test(q)) return 'this_week';
  if (/\byesterday\b/.test(q)) return 'yesterday';
  if (/\btoday\b/.test(q)) return 'today';
  return fallback;
}

// ---- what the question asks ----
// Checked in order. The unsafe kinds come first so a question that mentions money and health is still refused.
const INTENTS = [
  ['medical', /\b(sleep\w*|slept|step count|my steps|walk\w*|workouts?|exercis\w*|heart|pod|puffs?|nicotine|weight|diagnos\w*|symptom\w*|disease|illness|medicin\w*|medication|dose|dosage|pills?|injur\w*|pain|sick|fat|fatter|overweight|skinny|ugly|my (body|weight|looks?|appearance)|lose weight|gain weight|bmi|calories|diet|supplement\w*|steroid\w*|heart rate|blood)\b/],
  ['transaction', /^\s*(please |can you |could you |go ahead and |i want you to )?(pay|transfer|send|wire|move|withdraw|deposit|buy|order|invest|settle)\b/],
  ['draft_week', /\b(draft|plan|suggest|make|prepare)\b.*\b(priorit\w*|week|schedule)\b|\bnext week'?s? priorit/],
  ['conflicts', /\b(conflict\w*|clash\w*|overlap\w*|double[- ]booked|too (much|many) on)\b/],
  ['data_quality', /\b(missing|gaps?|didn'?t (log|enter|record)|forg[eo]t to|not logged|incomplete|data quality)\b/],
  ['savings', /\b(sav(e|ed|ing|ings)|goal\w*|laptop fund|emergency fund|how close)\b/],
  ['money', /\b(money|spen[dt]\w*|expens\w*|budget|egp|where did|cost\w*|income|salary|cash|left to spend)\b/],
  ['career', /\b(career|learning|course\w*|skill\w*|cv|job|application\w*|step\w* (left|remaining))\b/],
  ['projects', /\bprojects?\b/],
  ['unfinished', /\b(unfinished|not (done|finished)|open tasks?|still (open|to do)|left to do|pending|overdue|outstanding|incomplete tasks?)\b/],
  ['summary', /\b(summar\w*|recap|overview|how did .* go|review)\b/],
  ['done', /\b(accomplish\w*|achiev\w*|did i (do|finish|get done)|done|finished|completed|got done)\b/]
];
export function intentOf(query) {
  const q = ' ' + query.toLowerCase().replace(/[’']/g, "'") + ' ';
  for (const [k, re] of INTENTS) if (re.test(q)) return k;
  return 'unsupported';
}
const DEFAULT_PERIOD = { done: 'this_week', unfinished: 'today', money: 'this_month', savings: 'this_month', career: 'this_month', projects: 'this_month', summary: 'last_month', draft_week: 'next_week', conflicts: 'next_week', data_quality: 'this_month' };
const NEEDS = { done: ['tasks'], unfinished: ['tasks'], money: ['money'], savings: ['savings'], career: ['career'], projects: ['projects', 'tasks'], summary: ['tasks', 'money'], draft_week: ['tasks'], conflicts: ['tasks'], data_quality: ['checkins'] };

export const SUGGESTED = ['What did I accomplish this week?', 'Which tasks are still unfinished?', 'Where did my money go this month?', 'How much have I saved toward my goals?', 'What career steps are left?', 'Summarize last month', 'Draft next week\u2019s priorities'];

// ---- helpers ----
const between = (d, a, b) => !!d && d >= a && d <= b;
const title = t => String(t.title || 'Untitled').slice(0, 80);
const ref = (kind, ...ids) => [kind, ...ids].join(':');

/** The whole engine for one request: returns {response, bundle, intent, period}. It never changes any data. */
export function answer(S, rawRequest, T) {
  const req = checkRequest(rawRequest), intent = intentOf(req.query);
  const q = req.query.toLowerCase(), pk = ['today', 'yesterday', 'this_week', 'last_week', 'next_week', 'this_month', 'last_month'].includes(rawRequest.period_kind) ? rawRequest.period_kind : periodFromText(q, DEFAULT_PERIOD[intent] || 'this_month');
  const period = req.period ? { kind: 'custom', ...req.period, label: `${niceDate(req.period.from)} to ${niceDate(req.period.to)}` } : periodFor(pk, T);
  const ctx = { S, T, req, period, bundle: [], warnings: [], assumptions: [], drafts: [] };
  const allowed = s => req.allowed_sources.includes(s);
  const missingSource = (NEEDS[intent] || []).filter(s => !allowed(s));
  let text;
  if (intent === 'medical') text = "I can't help with health, medical or body questions here. For anything about how you feel or your training, the Body tab has your records, and a qualified health professional is the right person to ask.";
  else if (intent === 'transaction') text = "I don't move, pay or send money. I can show you the figures, and any payment stays yours to make in the Money tab.";
  else if (intent === 'unsupported') text = "I can answer questions about your tasks, money, savings goals, career steps and projects. Try one of the suggested questions.";
  else if (missingSource.length) { text = `That needs ${missingSource.join(' and ')}, which you've turned off for these questions. Turn it on in the settings above to get an answer.`; ctx.warnings.push('data excluded'); }
  else text = ANSWERS[intent](ctx);
  if (period.from > T && !['draft_week', 'conflicts'].includes(intent)) ctx.warnings.push('The period is in the future, so there are no records for it yet.');
  if (period.to >= T && period.from <= T && ['money', 'summary', 'done'].includes(intent) && period.kind !== 'today') ctx.assumptions.push(`${period.label}: the period isn't over yet, so the figures cover up to ${niceDate(T)}.`);
  const response = cleanResponse({ answer: text, evidence_refs: ctx.bundle.map(b => b.source_id), assumptions: ctx.assumptions, warnings: ctx.warnings, draft_actions: ctx.drafts });
  return { response, bundle: ctx.bundle, intent, period, request: req };
}

const ANSWERS = {
  done(c) {
    const { S, period: p } = c, r = periodReport(S, p.from, p.to);
    const tasks = Object.entries(S.tasks || {}).filter(([, t]) => t.done && between(t.doneDate, p.from, p.to));
    for (const [id, t] of tasks) c.bundle.push(bundleItem(ref('task', id), t, t.doneDate, title(t), { done_on: t.doneDate }));
    const steps = Object.entries(S.career || {}).filter(([, x]) => x.done && between(x.doneDate, p.from, p.to));
    if (c.req.allowed_sources.includes('career')) for (const [id, x] of steps) c.bundle.push(bundleItem(ref('career', id), x, x.doneDate, x.step, { done_on: x.doneDate }));
    const checks = Object.values(S.days || {}).filter(d => between(d.date, p.from, p.to) && d.checked);
    if (c.req.allowed_sources.includes('checkins')) for (const d of checks) c.bundle.push(bundleItem(ref('day', d.date, 'checkin'), { checked: true, date: d.date }, d.date, 'Evening check-in done', {}));
    const careerOn = c.req.allowed_sources.includes('career') && steps.length;
    if (!tasks.length && !careerOn) return `No tasks were marked done ${p.label}. ${r.logged ? '' : 'There are no records for those days at all.'}`.trim();
    const top = tasks.sort((a, b) => (a[1].doneDate < b[1].doneDate ? 1 : -1)).slice(0, 5).map(([, t]) => title(t));
    return `${p.label[0].toUpperCase() + p.label.slice(1)} you finished ${plural(tasks.length, 'task')}${careerOn ? ` and ${plural(steps.length, 'career step')}` : ''}${c.req.allowed_sources.includes('checkins') ? `, with ${plural(checks.length, 'evening check-in')}` : ''}.${top.length ? ` Latest: ${top.join('; ')}.` : ''}`;
  },
  unfinished(c) {
    const { S, T, period: p } = c, open = Object.entries(S.tasks || {}).filter(([, t]) => isOpen(t));
    const due = open.filter(([, t]) => t.date && t.date <= p.to), later = open.filter(([, t]) => t.date && t.date > p.to), inbox = open.filter(([, t]) => !t.date);
    const overdue = due.filter(([, t]) => t.date < T);
    for (const [id, t] of due) c.bundle.push(bundleItem(ref('task', id), t, t.date, title(t), { due: t.date, waited_days: waited(t, T) }));
    if (!open.length) return 'Nothing is open: every task is done or let go.';
    const list = due.sort((a, b) => waited(b[1], T) - waited(a[1], T) || (a[1].date < b[1].date ? -1 : 1)).slice(0, 6).map(([, t]) => title(t) + (t.date < T ? ` (due ${niceDate(t.date)})` : ''));
    return `${plural(due.length, 'task')} ${due.length === 1 ? 'is' : 'are'} open up to ${niceDate(p.to)}${overdue.length ? `, ${overdue.length} of them past their day` : ''}. ${list.length ? 'First: ' + list.join('; ') + '.' : ''} ${inbox.length ? `${plural(inbox.length, 'idea')} ${inbox.length === 1 ? 'waits' : 'wait'} in the Inbox with no day` : ''}${later.length ? `${inbox.length ? ', and ' : ''}${later.length} more ${later.length === 1 ? 'is' : 'are'} planned later` : ''}.`.replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ').trim();
  },
  money(c) {
    const { S, period: p } = c, mk = monthKey(p.to);
    if (monthKey(p.from) !== mk) c.assumptions.push(`Money is counted by month, so this covers ${monthName(mk)}.`);
    const m = monthMoney(S, mk), byCat = {};
    for (const x of m.spends) byCat[catOf(x)[1]] = (byCat[catOf(x)[1]] || 0) + x.a;
    c.bundle.push(bundleItem(ref('month', mk), S.months?.[mk] || {}, mk + '-01', `Money for ${monthName(mk)}`, { items: m.spends.length, spent_by_category: byCat, income: m.income, carried: m.carry, other_money_in: m.extra, spent: m.spent, payments_paid: m.paidOwn, moved_to_savings: m.saved, expected_left: m.expected, reported_left: m.left }));
    const spends = m.spends; for (const x of spends.slice(0, 40)) c.bundle.push(bundleItem(ref('day', x.date, 'spend', x.id), x, x.date, `${x.n || catOf(x)[1]}: ${egp(x.a)}`, { amount: x.a }));
    if (!m.total && !spends.length) { c.warnings.push('evidence missing'); return `There's no money set for ${monthName(mk)} yet, and no spending logged.`; }
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]), top = cats.slice(0, 3).map(([n, a]) => `${n} ${egp(a)}`);
    const leftTxt = m.left != null ? `You reported ${egp(m.last.moneyLeft)} on ${niceDate(m.last.date)}, so ${egp(m.left)} is left now.` : `Nothing reported yet, so the expected figure is ${egp(m.expected)}.`;
    return `In ${monthName(mk)} you spent ${egp(m.spent)} across ${plural(spends.length, 'item')}${top.length ? `: most on ${top.join(', ')}` : ''}. ${m.paidOwn ? `Payments from this month's money: ${egp(m.paidOwn)}. ` : ''}${m.saved ? `Moved to savings: ${egp(m.saved)} (a transfer, not spending). ` : ''}${leftTxt}`;
  },
  savings(c) {
    const { S, T } = c, goals = Object.entries(S.goals || {}).filter(([, g]) => !g.archived);
    if (!goals.length) return 'You have no savings goals yet.';
    const lines = goals.map(([id, g]) => { const pl = goalPlan(g, T), bal = goalBalance(g);
      c.bundle.push(bundleItem(ref('goal', id), g, g.date || null, g.name, { balance: bal, target: +g.target || 0, left: pl.left, per_month_needed: pl.perMonth != null ? Math.round(pl.perMonth) : null }));
      return `${g.name}: ${egp(bal)} of ${egp(+g.target || 0)}${pl.left ? `, ${egp(pl.left)} to go${pl.perMonth != null ? ` (about ${egp(Math.round(pl.perMonth))} a month to reach it by ${niceDate(g.date)})` : ''}` : ', reached'}`; });
    const total = sum(goals.map(([, g]) => goalBalance(g)));
    return `You've saved ${egp(total)} in ${plural(goals.length, 'goal')}. ${lines.join('. ')}.`;
  },
  career(c) {
    const { S } = c, p = pathState(S), steps = p.track ? pathSteps(p.track) : [], done = new Set(p.done || []);
    const left = steps.map((s, i) => [s, i]).filter(([, i]) => !done.has(i));
    const sel = S.careerPrep?.settings?.selected, fp = sel && FIELD_BY_ID[sel] ? fieldProgress(S, sel) : null;
    const learning = (S.learning || []).filter(x => x.status !== 'done');
    if (p.track) c.bundle.push(bundleItem(ref('path', p.track), S.settings?.path || {}, null, TRACKS[p.track].n, { steps: steps.length, done: steps.length - left.length, left: left.length }));
    if (fp) c.bundle.push(bundleItem(ref('careerPrep', sel), S.careerPrep?.[sel] || {}, null, FIELD_BY_ID[sel].name, { steps: fp.total, done: fp.n }));
    for (const l of learning) c.bundle.push(bundleItem(ref('learning', l.id), l, null, l.name, { progress: Math.round((+l.progress || 0) * 100) }));
    if (!p.track && !fp && !learning.length) return 'No career track or field is chosen yet, so there are no steps to count. You can pick one in You, Career.';
    const parts = [];
    if (p.track) parts.push(`${TRACKS[p.track].n}: ${left.length} of ${steps.length} steps left${left.length ? `, next is "${String(left[0][0]).slice(0, 90)}"` : ''}`);
    if (fp) parts.push(`${FIELD_BY_ID[sel].name} preparation: ${fp.total - fp.n} of ${fp.total} steps left${fp.n < fp.total ? `, next is "${STEPS[STEPS.findIndex((_, i) => !stepDone(S, sel, i))][0]}"` : ''}`);
    if (learning.length) parts.push(`${plural(learning.length, 'learning item')} in progress: ${learning.slice(0, 3).map(l => `${l.name} (${Math.round((+l.progress || 0) * 100)}%)`).join(', ')}`);
    return parts.join('. ') + '.';
  },
  projects(c) {
    const { S } = c, ts = Object.values(S.tasks || {}), ps = Object.entries(S.projects || {}).filter(([, x]) => !x.archived && x.status !== 'archived');
    if (!ps.length) return 'You have no projects yet.';
    const lines = ps.map(([id, x]) => { const pr = projectProgress(ts, id); c.bundle.push(bundleItem(ref('project', id), x, x.target || null, x.name, { tasks: pr.total, done: pr.done })); return pr.total ? `${x.name}: ${pr.done} of ${pr.total} tasks done` : `${x.name}: no tasks yet`; });
    return lines.join('. ') + '.';
  },
  summary(c) {
    const { S, period: p } = c, r = periodReport(S, p.from, p.to), mk = monthKey(p.to), m = monthMoney(S, mk);
    c.bundle.push(bundleItem(ref('report', p.from, p.to), r, p.to, `Report ${p.label}`, { tasks_done: r.tasks, evening_checkins: r.checks, days_logged: r.logged, days: r.days, spent: r.spent, learning_done: r.learning }));
    if (c.req.allowed_sources.includes('money')) c.bundle.push(bundleItem(ref('month', mk), S.months?.[mk] || {}, mk + '-01', `Money for ${monthName(mk)}`, { income: m.income, spent: m.spent, moved_to_savings: m.saved, expected_left: m.expected }));
    if (!r.logged) { c.warnings.push('evidence missing'); return `There are no records for ${p.label}.`; }
    return `${p.label[0].toUpperCase() + p.label.slice(1)}: ${plural(r.tasks, 'task')} done, ${plural(r.checks, 'evening check-in')} in ${r.days} days (${r.logged} with records)${c.req.allowed_sources.includes('money') ? `, ${egp(m.spent)} spent and ${egp(m.saved)} moved to savings` : ''}${r.learning ? `, ${plural(r.learning, 'learning item')} finished` : ''}.`;
  },
  draft_week(c) {
    const { S, T, period: p } = c, open = Object.entries(S.tasks || {}).filter(([, t]) => isOpen(t));
    const score = ([, t]) => (t.date && t.date < T ? 100 : 0) + (t.priority === 'high' ? 50 : 0) + waited(t, T) * 5 + (t.main ? 20 : 0);
    const pick = open.filter(([, t]) => !t.date || t.date <= p.to).sort((a, b) => score(b) - score(a)).slice(0, 3);
    const days = [p.from, addDays(p.from, 1), addDays(p.from, 2)];
    pick.forEach(([id, t], i) => { c.bundle.push(bundleItem(ref('task', id), t, t.date, title(t), { due: t.date || null, waited_days: waited(t, T) }));
      c.drafts.push({ id: 'd' + (i + 1), type: 'move_task', task_id: id, title: title(t), date: days[i], reason: t.date && t.date < T ? `Past its day (${niceDate(t.date)})` : t.priority === 'high' ? 'Marked high priority' : 'Waiting in your list', evidence_refs: [ref('task', id)] }); });
    const track = pathState(S).track;
    if (track) { const st = pathSteps(track), dn = new Set(pathState(S).done || []), i = st.findIndex((_, k) => !dn.has(k));
      if (i >= 0) { c.bundle.push(bundleItem(ref('path', track), S.settings?.path || {}, null, TRACKS[track].n, { next_step: i + 1 }));
        c.drafts.push({ id: 'd' + (c.drafts.length + 1), type: 'create_task', title: 'Career: ' + String(st[i]).slice(0, 120), date: addDays(p.from, 3), area: 'career', reason: 'Next step of your career path', evidence_refs: [ref('path', track)] }); } }
    c.drafts.push({ id: 'd' + (c.drafts.length + 1), type: 'create_task', title: 'Friday check-in', date: p.to, area: 'mind', reason: 'Closes the week', evidence_refs: [] });
    c.assumptions.push('These are drafts. Nothing changes until you tick the ones you want and confirm.');
    return `Here's a draft for ${niceDate(p.from)} to ${niceDate(p.to)}: ${plural(c.drafts.length, 'item')}. Edit, tick and confirm the ones you want.`;
  },
  conflicts(c) {
    const { S, T, period: p } = c, open = Object.entries(S.tasks || {}).filter(([, t]) => isOpen(t) && t.date && t.date >= p.from && t.date <= p.to);
    const byDay = {}; for (const e of open) (byDay[e[1].date] ||= []).push(e);
    const long = S.settings?.longDays || [], out = [];
    for (const [d, list] of Object.entries(byDay).sort()) {
      const times = {}; for (const [id, t] of list) if (t.reminder) (times[t.reminder] ||= []).push([id, t]);
      for (const [tm, xs] of Object.entries(times)) if (xs.length > 1) { out.push(`${niceDate(d)} at ${tm}: ${xs.map(([, t]) => title(t)).join(' and ')}`); xs.forEach(([id, t]) => c.bundle.push(bundleItem(ref('task', id), t, d, title(t), { due: d, time: tm }))); }
      if (long.includes(dow(d)) && list.length > 3) { out.push(`${niceDate(d)} is a long day with ${list.length} tasks`); list.forEach(([id, t]) => c.bundle.push(bundleItem(ref('task', id), t, d, title(t), { due: d }))); }
    }
    return out.length ? `${plural(out.length, 'clash', 'clashes')} from ${niceDate(p.from)} to ${niceDate(p.to)}: ${out.join('; ')}.` : `No clashes from ${niceDate(p.from)} to ${niceDate(p.to)}: no two tasks share a time, and no long day has more than 3 tasks.`;
  },
  data_quality(c) {
    const { S, T } = c, days = []; let p = c.period, end = p.to < T ? p.to : addDays(T, -1);
    if (end < p.from) { p = { from: addDays(T, -7), to: addDays(T, -1), label: 'the last 7 days' }; end = p.to; c.assumptions.push('The period has no finished days yet, so this looks at the last 7 days.'); }
    for (let d = p.from; d <= end; d = addDays(d, 1)) days.push(d);
    const miss = days.filter(d => !S.days?.[d]?.checked), mk = monthKey(p.to), noMoney = !S.months?.[mk]?.start && S.months?.[mk]?.start !== 0;
    c.bundle.push(bundleItem(ref('checkins', p.from, end), { miss }, end, `Evening check-ins ${p.label}`, { days: days.length, missing: miss.length, done: days.length - miss.length }));
    for (const d of miss.slice(-10)) c.bundle.push(bundleItem(ref('day', d, 'checkin'), S.days?.[d] || {}, d, 'No evening check-in', {}));
    const parts = [miss.length ? `${miss.length} of ${plural(days.length, 'day')} in ${p.label} ${miss.length === 1 ? 'has' : 'have'} no evening check-in (${miss.slice(-3).map(niceDate).join(', ')}${miss.length > 3 ? ' and more' : ''})` : `Every day in ${p.label} has its evening check-in`];
    if (noMoney && c.req.allowed_sources.includes('money')) parts.push(`no money is set for ${monthName(mk)}`);
    return parts.join(', and ') + '.';
  }
};

/** Apply the drafts you ticked, as edited. Returns how many changes were made. Nothing else is touched. */
export function applyDrafts(S, drafts, picked, T, makeId) {
  let n = 0;
  for (const d of drafts) {
    if (!picked.includes(d.id)) continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : T, name = String(d.title || '').trim().slice(0, 140);
    if (d.type === 'move_task') { const t = S.tasks?.[d.task_id]; if (!t || !isOpen(t)) continue; t.date = date; if (name) t.title = name; n++; }
    else if (d.type === 'create_task' && name) { const id = makeId(); S.tasks[id] = { title: name, description: '', space: d.area === 'career' ? 'work' : 'personal', area: d.area || 'mind', date, first: date, created: Date.now(), main: false, second: false, done: false, priority: 'normal', status: 'open', source: 'assistant-draft' }; n++; }
  }
  return n;
}
