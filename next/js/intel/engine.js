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
import * as W from '../calc/wallets.js';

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
    case 'this_year': return { kind, from: T.slice(0, 4) + '-01-01', to: T, label: T.slice(0, 4) + ' so far' };
    case 'last_year': { const y = String(+T.slice(0, 4) - 1); return { kind, from: y + '-01-01', to: y + '-12-31', label: y }; }
    default: return { kind: 'this_month', from: mk + '-01', to: T, label: monthName(mk) + ' so far' };
  }
}
export function periodFromText(q, fallback) {
  if (/\blast year\b|previous year/.test(q)) return 'last_year';
  if (/\bthis year\b|\byear\b|\bannual\b|\byearly\b/.test(q)) return 'this_year';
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
  ['search', /^\s*(find|search( for)?|look (for|up)|show me (everything|all|what) (about|on|with))\b|\bwhere did i (write|put|note|mention)\b|\bmention(s|ed)? of\b/],
  ['prioritize', /\b(what should i (do|work on|start|focus on|tackle)( first| next| today)?|what('s| is) (most important|next)|(help me )?prioriti[sz]e|most important (task|thing)s?|focus on today)\b/],
  ['conflicts', /\b(conflict\w*|clash\w*|overlap\w*|double[- ]booked|too (much|many) on)\b/],
  ['data_quality', /\b(missing|gaps?|didn'?t (log|enter|record)|forg[eo]t to|not logged|incomplete|data quality)\b/],
  ['wallets', /\b(wallets?|instapay|cash (i'?m |am i )?carry\w*|carrying|cash (with me|on me|at home)|(money|cash)( \w+){0,2} at home|where is my money|unclassified|unsorted|not sorted|unexplained|reconcil\w*|which (wallet|account) .*(most|used)|after (the |my )?(upcoming )?payments|payments (are )?(coming|approaching|due)|upcoming payments)\b/],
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
  for (const [k, re] of INTENTS) if (re.test(q)) return k === 'prioritize' && /\b(next|this|coming) week\b/.test(q) ? 'draft_week' : k;
  return 'unsupported';
}
const DEFAULT_PERIOD = { wallets: 'this_month', search: 'this_year', prioritize: 'today', done: 'this_week', unfinished: 'today', money: 'this_month', savings: 'this_month', career: 'this_month', projects: 'this_month', summary: 'last_month', draft_week: 'next_week', conflicts: 'next_week', data_quality: 'this_month' };
const NEEDS = { wallets: ['money'], search: ['tasks'], prioritize: ['tasks'], done: ['tasks'], unfinished: ['tasks'], money: ['money'], savings: ['savings'], career: ['career'], projects: ['projects', 'tasks'], summary: ['tasks', 'money'], draft_week: ['tasks'], conflicts: ['tasks'], data_quality: ['checkins'] };

export const SUGGESTED = ['Where is my money right now?', 'What should I do first today?', 'What did I accomplish this week?', 'Which tasks are still unfinished?', 'Where did my money go this month?', 'How much have I saved toward my goals?', 'What career steps are left?', 'Summarize last month', 'Draft next week\u2019s priorities'];

// ---- helpers ----
const between = (d, a, b) => !!d && d >= a && d <= b;
const title = t => String(t.title || 'Untitled').slice(0, 80);
const ref = (kind, ...ids) => [kind, ...ids].join(':');

/** The whole engine for one request: returns {response, bundle, intent, period}. It never changes any data. */
export function answer(S, rawRequest, T) {
  const req = checkRequest(rawRequest), intent = intentOf(req.query);
  const q = req.query.toLowerCase(), pk = ['today', 'yesterday', 'this_week', 'last_week', 'next_week', 'this_month', 'last_month', 'this_year', 'last_year'].includes(rawRequest.period_kind) ? rawRequest.period_kind : periodFromText(q, DEFAULT_PERIOD[intent] || 'this_month');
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
  // Wallets: only figures worked out by calc/wallets.js, from your own records. Never a move of money.
  wallets(c) {
    const { S, T, period: p } = c, q = c.req.query.toLowerCase();
    if (!W.walletsOn(S)) return 'You haven\u2019t set up wallets yet. In Money, tap "Set up wallets" and type what each one holds.';
    const L = W.ledger(S), sm = W.walletsSummary(S, L), rec = W.reconciliation(S, L), mk = monthKey(p.to), m = monthMoney(S, monthKey(T));
    for (const w of sm.list.filter(x => !x.archived)) c.bundle.push(bundleItem(ref('wallet', w.id), { id: w.id, current: w.current, lastCheck: w.lastCheck }, w.lastCheck?.date || T, `${w.name}: ${egp(w.current)}`, { balance: w.current, last_counted: w.lastCheck?.date || null, not_explained: w.pending }));
    const list = sm.list.filter(x => !x.archived).map(w => `${w.name} ${egp(w.current)}`).join(', ');
    const uncounted = sm.list.filter(w => !w.archived && !w.lastCheck).map(w => w.name);
    if (uncounted.length) c.assumptions.push(`${uncounted.join(' and ')} ${uncounted.length === 1 ? 'hasn\u2019t' : 'haven\u2019t'} been counted yet, so ${uncounted.length === 1 ? 'that figure is' : 'those figures are'} worked out from your entries.`);
    if (/carry|with me|on me/.test(q)) { const w = sm.list.find(x => x.id === 'cash-me'); return w ? `You should have ${egp(w.current)} with you.${w.lastCheck ? ` You last counted it on ${niceDate(w.lastCheck.date)}.` : ''}` : 'There\u2019s no "Cash with me" wallet set up.'; }
    if (/at home/.test(q)) { const w = sm.list.find(x => x.id === 'cash-home'); return w ? `There should be ${egp(w.current)} at home.${w.lastCheck ? ` You last counted it on ${niceDate(w.lastCheck.date)}.` : ''}` : 'There\u2019s no "Cash at home" wallet set up.'; }
    if (/unclassified|unsorted|not sorted|unexplained|reconcil/.test(q)) {
      for (const d of [...rec.missing, ...rec.extra]) c.bundle.push(bundleItem(ref('check', d.check.id), d.check, d.date, `${d.name}: counted ${egp(d.actual)}, expected ${egp(d.expected)}`, { difference: d.diff }));
      if (!rec.pendingTotal && !rec.unsortedTotal) return 'Nothing is waiting: every difference is explained and all spending is sorted.';
      return `${rec.pendingTotal ? `${egp(rec.pendingTotal)} isn\u2019t explained yet, across ${plural(rec.missing.length + rec.extra.length, 'count')}. ` : ''}${rec.unsortedTotal ? `${egp(rec.unsortedTotal)} of spending is marked "not sorted yet". ` : ''}You can sort both in Money, under Reconciliation.`.trim();
    }
    if (/which .*(most|used)/.test(q)) { const sp = W.spendingBy(S, mk + '-01', p.to, L), top = sp.byWallet.filter(x => x.id)[0]; return top ? `In ${monthName(mk)} you spent most from ${top.name}: ${egp(top.v)} of ${egp(sp.total)}.${sp.unspecified ? ` ${egp(sp.unspecified)} has no wallet.` : ''}` : `No spending with a wallet in ${monthName(mk)} yet.`; }
    if (/instapay|bank/.test(q) && /spen[dt]/.test(q)) { const sp = W.spendingBy(S, mk + '-01', p.to, L), v = sp.byWallet.find(x => x.id === 'instapay')?.v || 0; return `Through InstaPay / Bank you spent ${egp(v)} in ${monthName(mk)} so far.`; }
    if (/payments?/.test(q)) {
      for (const d of m.unpaid) c.bundle.push(bundleItem(ref('payment', d.id), d, null, `${d.name}: ${egp(+(d.monthly ?? d.amount) || 0)}`, { due_day: d.dueDay }));
      if (!m.unpaid.length) return `Nothing left to pay this month. You have ${egp(sm.total)} in your wallets.`;
      const kept = W.reserved(S), after = sm.total - kept - m.owed;
      return `Still to pay this month: ${m.unpaid.map(d => `${d.name} ${egp(+(d.monthly ?? d.amount) || 0)} on day ${d.dueDay}`).join(', ')}. After them, ${egp(after)} would be left in your wallets${kept ? `, not counting ${egp(kept)} kept for goals` : ''}.`;
    }
    const day = W.dayFigures(S, T, L);
    return `You have ${egp(sm.total)} in your wallets: ${list}.${day.spent ? ` Spent today: ${egp(day.spent)}.` : ''}${rec.pendingTotal ? ` ${egp(rec.pendingTotal)} isn\u2019t explained yet.` : ''}`;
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
    const months = []; for (let k = monthKey(p.from); k <= mk; k = nextMonth(k)) months.push(k);
    if (months.length > 1) { // a year or any span of months: money is added month by month, each from its own figures
      const ms = months.map(k => [k, monthMoney(S, k)]).filter(([k]) => S.months?.[k] || spendsIn(S.days || {}, k).length);
      const spent = sum(ms.map(([, x]) => x.spent)), saved = sum(ms.map(([, x]) => x.saved)), income = sum(ms.map(([, x]) => x.income));
      c.bundle.push(bundleItem(ref('report', p.from, p.to), r, p.to, `Report ${p.label}`, { tasks_done: r.tasks, evening_checkins: r.checks, days_logged: r.logged, days: r.days, learning_done: r.learning }));
      if (c.req.allowed_sources.includes('money')) for (const [k, x] of ms) c.bundle.push(bundleItem(ref('month', k), S.months?.[k] || {}, k + '-01', `Money for ${monthName(k)}`, { income: x.income, spent: x.spent, moved_to_savings: x.saved }));
      if (!r.logged) { c.warnings.push('evidence missing'); return `There are no records for ${p.label}.`; }
      const money = c.req.allowed_sources.includes('money') && ms.length ? ` Across ${plural(ms.length, 'month')} with money set, ${egp(income)} came in, ${egp(spent)} was spent and ${egp(saved)} went to savings.` : '';
      return `${p.label[0].toUpperCase() + p.label.slice(1)}: ${plural(r.tasks, 'task')} done and ${plural(r.checks, 'evening check-in')} over ${plural(r.logged, 'day')} with records, out of ${r.days}.${money}`;
    }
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
  prioritize(c) {
    // The same scoring as the weekly draft, shown with its reasons. It reads only; nothing is moved.
    const { S, T } = c, open = Object.entries(S.tasks || {}).filter(([, t]) => isOpen(t) && (!t.date || t.date <= T));
    if (!open.length) return 'Nothing is open for today or before. Your list is clear.';
    const why = t => [t.date && t.date < T ? `${diffDays(t.date, T)} day${diffDays(t.date, T) === 1 ? '' : 's'} past its day` : t.date === T ? 'due today' : '', t.priority === 'high' ? 'high priority' : '', t.main ? 'your main priority' : '', !t.date && waited(t, T) >= 7 ? `waiting ${waited(t, T)} days` : ''].filter(Boolean);
    const score = t => (t.date && t.date < T ? 100 : 0) + (t.date === T ? 40 : 0) + (t.priority === 'high' ? 50 : 0) + (t.main ? 60 : 0) + Math.min(waited(t, T), 30) * 2;
    const top = open.sort((a, b) => score(b[1]) - score(a[1]) || (a[1].date || '9') .localeCompare(b[1].date || '9')).slice(0, 3);
    for (const [id, t] of top) c.bundle.push(bundleItem(ref('task', id), t, t.date || null, title(t), { due: t.date || null, days_past: t.date && t.date < T ? diffDays(t.date, T) : 0, waited_days: waited(t, T), priority: t.priority || null, main: !!t.main }));
    c.assumptions.push('Order: past its day, then your main priority, high priority, due today, then time waiting.');
    return `Start with ${top.map(([, t], i) => `${i + 1}. ${title(t)}${why(t).length ? ` (${why(t).join(', ')})` : ''}`).join('; ')}.${open.length > 3 ? ` ${plural(open.length - 3, 'more task')} can wait.` : ''}`;
  },
  search(c) {
    // Finds words in your own records' titles and notes. Sources you turned off are not searched.
    const { S } = c, q = c.req.query.toLowerCase().replace(/^\s*(find|search( for)?|look (for|up)|show me (everything|all|what) (about|on|with))\s*/, '').replace(/\b(my|the|a|an|about|on|in|for|where|did|i|write|put|note|mention(s|ed)?|of|everything|all|records?|notes?)\b/g, ' ');
    const words = [...new Set(q.split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3))].slice(0, 5);
    if (!words.length) return 'Tell me a word to look for, like "find Power BI".';
    const hay = (...xs) => xs.filter(Boolean).join(' ').toLowerCase(), has = h => words.every(w => h.includes(w));
    const hits = [];
    for (const [id, t] of Object.entries(S.tasks || {})) if (has(hay(t.title, t.description, t.note))) hits.push([ref('task', id), t, t.date || null, title(t), { kind: 'task', done: !!t.done }]);
    if (c.req.allowed_sources.includes('projects')) for (const [id, x] of Object.entries(S.projects || {})) if (has(hay(x.name, x.note, x.notes))) hits.push([ref('project', id), x, x.target || null, x.name, { kind: 'project' }]);
    if (c.req.allowed_sources.includes('career')) for (const x of S.learning || []) if (has(hay(x.name, x.note))) hits.push([ref('learning', x.id), x, null, x.name, { kind: 'learning' }]);
    if (c.req.allowed_sources.includes('money')) for (const d of Object.values(S.days || {})) for (const x of d.spends || []) if (has(hay(x.n))) hits.push([ref('day', d.date, 'spend', x.id), x, d.date, `${x.n}: ${egp(x.a)}`, { kind: 'spend', amount: x.a }]);
    for (const h of hits.slice(0, 40)) c.bundle.push(bundleItem(...h));
    if (!hits.length) return `Nothing in your records mentions ${words.map(w => `"${w}"`).join(' and ')}.`;
    const kinds = {}; for (const h of hits) kinds[h[4].kind] = (kinds[h[4].kind] || 0) + 1;
    return `${plural(hits.length, 'record')} mention ${words.map(w => `"${w}"`).join(' and ')}: ${Object.entries(kinds).map(([k, n]) => plural(n, k)).join(', ')}. First: ${hits.slice(0, 4).map(h => h[3]).join('; ')}.`;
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
