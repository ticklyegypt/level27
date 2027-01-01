// V3 smart insights. Each one is worked out from your records with fixed rules, says why it appeared, and lists the
// records behind it. What you do with a card (Dismiss, Not relevant, Review later) is saved as its own record in
// `insightState`, so it syncs like any other record and a dismissed card stays dismissed on every device.
import { addDays, dow, monthKey, daysInMonth, niceDate, monthName } from '../core/time.js';
import { egp, plural } from '../core/format.js';
import { monthMoney, goalBalance, goalPlan } from '../calc/money.js';
import { isOpen, waited, projectProgress } from '../calc/plan.js';
import { pathState } from '../calc/legacy-career.js';
import { isoWeek } from '../core/time.js';

const ref = (...p) => p.join(':');
/** All insights for day T, newest rules first. Each: {id, kind, title, why, evidence_refs}. Health data is never read. */
export function buildInsights(S, T) {
  const out = [], add = (id, kind, title, why, evidence_refs) => out.push({ id, kind, title, why, evidence_refs });
  const open = Object.entries(S.tasks || {}).filter(([, t]) => isOpen(t));
  // Tasks: moved again and again.
  const stuck = open.filter(([, t]) => waited(t, T) >= 5).sort((a, b) => waited(b[1], T) - waited(a[1], T));
  if (stuck.length) add(`tasks-stuck:${T.slice(0, 7)}`, 'tasks', `${plural(stuck.length, 'task')} keep moving to the next day`, `${stuck.slice(0, 3).map(([, t]) => `"${t.title}" has waited ${plural(waited(t, T), 'day')}`).join('; ')}. Splitting one into a smaller first step, or letting it go, would clear the list.`, stuck.slice(0, 5).map(([id]) => ref('task', id)));
  // Money: spending pace against what's left for the month.
  const mk = monthKey(T), m = monthMoney(S, mk), dayN = +T.slice(8), dim = daysInMonth(mk);
  if (m.total > 0 && dayN >= 5) {
    const pace = m.spent / dayN, projected = Math.round(pace * dim), room = m.total - m.paidOwn - m.saved - m.owed;
    if (projected > room) add(`money-pace:${mk}`, 'money', 'Spending is ahead of the month', `You've spent ${egp(m.spent)} in ${plural(dayN, 'day')}. At that pace ${monthName(mk)} ends near ${egp(projected)}, more than the ${egp(Math.max(0, room))} left after payments and savings.`, [ref('month', mk)]);
  }
  // Savings: a goal with a date that the current balance won't reach.
  for (const [id, g] of Object.entries(S.goals || {})) { const pl = goalPlan(g, T); if (g.date && pl.left > 0 && pl.perMonth != null && pl.months <= 3)
    add(`goal-close:${id}:${mk}`, 'savings', `${g.name}: ${egp(pl.left)} to go by ${niceDate(g.date)}`, `The goal holds ${egp(goalBalance(g))} of ${egp(+g.target || 0)}. Reaching it on time needs about ${egp(Math.round(pl.perMonth))} a month for ${plural(pl.months, 'month')}.`, [ref('goal', id)]); }
  // Career: no step set for this week.
  const week = isoWeek(T), hasStep = Object.values(S.career || {}).some(c => c.week === week);
  if (pathState(S).track && !hasStep) add(`career-week:${week}`, 'career', 'No career step set for this week', 'You have a career track, but nothing is set for this week. One small step keeps it moving.', [ref('path', pathState(S).track)]);
  // Schedule: a long day with more than three tasks in the next 7 days.
  const long = S.settings?.longDays || [];
  for (let i = 0; i < 7; i++) { const d = addDays(T, i), list = open.filter(([, t]) => t.date === d); if (long.includes(dow(d)) && list.length > 3)
    add(`long-day:${d}`, 'schedule', `${niceDate(d)} is a long day with ${list.length} tasks`, 'Long days leave less room. Moving one or two would make it lighter.', list.map(([id]) => ref('task', id))); }
  // Projects: active with no open task.
  const ts = Object.values(S.tasks || {});
  for (const [id, p] of Object.entries(S.projects || {})) if (p.status === 'active' && !ts.some(t => t.project === id && isOpen(t)))
    add(`project-idle:${id}:${mk}`, 'projects', `${p.name} has no next task`, `It's active, with ${projectProgress(ts, id).done} done and nothing open. Adding one next step keeps it from stalling.`, [ref('project', id)]);
  // Data quality: evening check-ins missing in the last 7 finished days.
  const miss = []; for (let i = 1; i <= 7; i++) { const d = addDays(T, -i); if (!S.days?.[d]?.checked) miss.push(d); }
  if (miss.length >= 3) add(`checkins:${addDays(T, -1)}`, 'data', `${miss.length} of the last 7 days have no evening check-in`, 'Reports and these insights are only as complete as the days you log.', miss.map(d => ref('day', d, 'checkin')));
  if (!S.months?.[mk] || S.months[mk].start == null) add(`money-unset:${mk}`, 'data', `No money set for ${monthName(mk)}`, 'Money left and spending pace can\u2019t be worked out until this month\u2019s money is entered.', [ref('month', mk)]);
  return out;
}
/** Insights that aren't put away. Review later hides a card until its date. */
export function visibleInsights(S, T) {
  const st = S.insightState || {};
  return buildInsights(S, T).filter(x => { const s = st[x.id]; return !s || (s.action === 'later' && s.until && s.until <= T); });
}
/** Record what you did with a card: dismiss, irrelevant or later (for 3 days). */
export function setInsightState(S, id, action, T) {
  if (!['dismiss', 'irrelevant', 'later'].includes(action) || typeof id !== 'string') return false;
  S.insightState ||= {}; S.insightState[id] = { action, at: T, until: action === 'later' ? addDays(T, 3) : null };
  return true;
}
