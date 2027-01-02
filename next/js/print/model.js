// Level 27 Command Book: what each printed page says, worked out from your records only. No DOM here.
// Three kinds of date: past (what you recorded), today (what you have so far) and future (what is planned).
// For a future date nothing actual is made up: no balances, spending, sleep or ticks. The latest counted wallet
// balances are shown with the date they were counted, and everything else unknown is left blank to fill in by hand.
import { addDays, diffDays, dow, monthKey, prevMonth, daysInMonth, niceDate, monthName, isoWeek, DOW } from '../core/time.js';
import { prayerTimes, PRAYERS } from '../calc/prayers.js';
import { service } from '../calc/service.js';
import { totals, totalXP, levelOf, AREAS, keptWeeks, treeStage } from '../calc/xp.js';
import { monthMoney, debtsDue, goalBalance, goalPlan, catOf, dailyAllowance, moneyLeft } from '../calc/money.js';
import * as W from '../calc/wallets.js';

export const SPACES = { personal: 'Personal', work: 'SpaceCo' };
const sum = xs => Math.round(xs.reduce((a, b) => a + (+b || 0), 0) * 100) / 100;
const open = t => t && !t.done && !t.dropped && t.status !== 'dropped' && !t.archived;
// Deleted tasks (task management's soft delete) never print; archived ones only count where they were finished.
const tasksOf = S => Object.entries(S.tasks || {}).filter(([, t]) => t && !t.deleted).map(([id, t]) => ({ id, ...t }));

export function whenOf(T, today) { return T < today ? 'past' : T === today ? 'today' : 'future'; }
export function dayKind(S, T) {
  const st = S.settings || {};
  if ((st.longDays || []).includes(dow(T))) return { key: 'long', label: st.longLabel || 'Long day' };
  if (dow(T) === 5) return { key: 'free', label: 'Free day' };
  return { key: 'work', label: `${st.workName && st.workName !== 'Work' ? st.workName : 'SpaceCo'} day` };
}

/** Tasks for a date. Past: what was planned for it and what was done that day. Future or today: what is planned. */
export function dayTasks(S, T, today) {
  const all = tasksOf(S), w = whenOf(T, today);
  const onDay = t => w === 'past' ? (t.done ? t.doneDate === T : t.date === T) : (t.done ? t.doneDate === T : t.date === T || (w === 'today' && t.date && t.date < T && open(t)));
  const list = all.filter(t => !t.dropped && !(t.archived && !t.done) && t.date && onDay(t)).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (b.second ? 1 : 0) - (a.second ? 1 : 0) || rank(a) - rank(b) || String(a.title).localeCompare(b.title));
  const overdue = w === 'past' ? [] : all.filter(t => open(t) && t.date && t.date < T && !list.includes(t));
  const upcoming = all.filter(t => open(t) && t.date && t.date > T && t.date <= addDays(T, 7)).sort((a, b) => a.date < b.date ? -1 : 1);
  const projects = Object.entries(S.projects || {}).map(([id, p]) => ({ id, ...p })).filter(p => p.status !== 'done' && p.status !== 'archived');
  return { list, main: list.find(t => t.main) || null, second: list.filter(t => t.second && !t.main), overdue, upcoming, projects };
}
const PRI = { high: 0, medium: 1, low: 2 };
const rank = t => PRI[t.priority] ?? 1;

/** The wallets on a date. Past: balances at the end of that day. Today: balances now. Future: the latest known,
 *  each with the date it was last counted; nothing is projected as if it were actual. */
export function dayWallets(S, T, today) {
  if (!W.walletsOn(S)) return null;
  const w = whenOf(T, today), L = W.ledger(S), until = w === 'past' ? W.endOfDay(T) - 1 : Infinity;
  const list = W.activeWallets(S).map(x => {
    const st = W.walletState(S, x.id, L, until), startSt = W.walletState(S, x.id, L, W.endOfDay(addDays(T, -1)) - 1);
    const dayChecks = L.checks.filter(c => c.w === x.id && c.date === T).sort((a, b) => a.at - b.at);
    return { id: x.id, name: x.name, kind: x.kind, opening: w === 'future' ? null : startSt.current, current: st.current,
      lastCounted: st.lastCheck ? st.lastCheck.date : null, counted: dayChecks.at(-1)?.v ?? null, pending: st.pending };
  });
  const day = w === 'future' ? null : W.dayFigures(S, T, L), rec = W.reconciliation(S, L);
  return { when: w, list, total: sum(list.map(x => x.current)), day, pendingTotal: rec.pendingTotal, unsortedTotal: rec.unsortedTotal,
    reserved: W.reserved(S), latestCount: list.map(x => x.lastCounted).filter(Boolean).sort().at(-1) || null };
}

export function dayMoney(S, T, today) {
  const mk = monthKey(T), m = monthMoney(S, mk), w = whenOf(T, today);
  const legacy = w === 'future' ? [] : (S.days[T]?.spends || []).filter(x => !x.at && !x.w); // entries from before wallets
  const unpaid = (m.unpaid || []).map(d => ({ name: d.name, amount: +(d.monthly ?? d.amount) || 0, dueDay: d.dueDay }))
    .filter(d => !d.dueDay || +d.dueDay >= +T.slice(8)).sort((a, b) => (a.dueDay || 0) - (b.dueDay || 0));
  const goals = Object.entries(S.goals || {}).map(([id, g]) => { const p = goalPlan(g, T); return { id, name: g.name, target: +g.target || 0, balance: goalBalance(g), pc: p.pc }; });
  return { month: mk, wallets: dayWallets(S, T, today), unpaid, goals, legacy, allowance: w === 'past' ? null : dailyAllowance(m, T).perDay,
    left: m.total ? moneyLeft(m) : null };
}

export function dayFaith(S, T, today) {
  const p = prayerTimes(S.settings?.city, T), d = S.days?.[T], w = whenOf(T, today);
  return { times: PRAYERS.map(k => ({ name: k, at: p[k], done: w === 'future' || !d ? null : (d.prayers || []).includes(k) ? true : w === 'past' ? false : null })), // today: not yet is a blank box
    habits: Object.entries(S.settings?.habits || {}).map(([k, name]) => ({ name, value: w === 'future' ? null : d?.habits?.[k] === 'no' && w === 'today' ? null : d?.habits?.[k] ?? null })),
    water: w === 'future' ? null : d?.water ?? null, waterGoal: S.settings?.waterGoal || 8,
    sleep: w === 'future' ? null : d?.sleep ?? null, steps: w === 'future' ? null : d?.steps ?? null,
    workout: w === 'future' ? null : d?.workout || null, trainDay: (S.settings?.trainDays || []).includes(dow(T)) };
}

export function dayCareer(S, T) {
  const path = S.settings?.path || {}, wk = isoWeek(T);
  const step = Object.values(S.career || {}).find(c => c.week === wk) || null;
  const learning = (S.learning || []).filter(l => l.status !== 'done' && l.status !== 'dropped');
  const items = S.careerItems || [];
  const prep = Object.values(S.careerPrep || {});
  const tasks = tasksOf(S).filter(t => open(t) && t.area === 'career').sort((a, b) => (a.date || '9') < (b.date || '9') ? -1 : 1).slice(0, 8);
  return { track: path.track || null, step, learning, skills: items.filter(x => x.kind === 'skill'), certificates: items.filter(x => x.kind === 'certificate' || x.kind === 'cert'),
    portfolio: items.filter(x => x.kind === 'project' || x.kind === 'portfolio'), applications: items.filter(x => x.kind === 'application' || x.kind === 'job'), prep, tasks };
}

export function dayHead(S, T, today) {
  const sv = service(S.settings?.countdown, S.settings?.longDays || [], T), L = levelOf(totalXP(S.days || {}));
  const next = sv ? sv.milestones.find(m => m.date && m.date >= T) : null;
  return { date: T, nice: `${niceDate(T)}, ${T.slice(0, 4)}`, when: whenOf(T, today), kind: dayKind(S, T),
    countdown: sv ? { label: S.settings.countdown.label || 'Countdown', left: sv.left, pc: Math.round(sv.pc * 100), blocksLeft: sv.blocks.length, next } : null,
    level: whenOf(T, today) === 'future' ? null : { level: L.l, xp: totalXP(S.days || {}), today: sum(Object.values(S.days?.[T]?.xp || {})) },
    week: S.weeks?.[Object.keys(S.weeks || {}).filter(k => k <= T && k > addDays(T, -7)).sort().at(-1)]?.priorities || [] };
}

/** Everything the daily Command Book prints for one date. */
export function dayModel(S, T, today) {
  const tk = dayTasks(S, T, today), when = whenOf(T, today);
  return { head: dayHead(S, T, today), tasks: tk, money: dayMoney(S, T, today), faith: dayFaith(S, T, today), career: dayCareer(S, T),
    review: when === 'future' ? null : { done: tk.list.filter(t => t.done), open: tk.list.filter(t => !t.done), checked: !!S.days?.[T]?.checked } };
}

// ---------- week and month

export const weekStart = T => addDays(T, -((dow(T) + 1) % 7)); // weeks start on Saturday, as in the app's weekly plans
export function periodDays(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }

/** Coverage: how many days in a period have each kind of record. Missing is never counted as zero. */
export function coverage(S, days) {
  const d = x => S.days?.[x];
  const has = f => days.filter(x => d(x) && f(d(x))).length;
  return { days: days.length, prayers: has(r => Array.isArray(r.prayers) && r.prayers.length > 0), sleep: has(r => r.sleep != null), steps: has(r => r.steps != null),
    water: has(r => r.water > 0), checkins: has(r => r.checked), habits: has(r => Object.keys(r.habits || {}).length > 0) };
}

function tasksInPeriod(S, from, to) {
  const all = tasksOf(S), inP = x => x && x >= from && x <= to;
  const created = all.filter(t => t.created && inP(typeof t.created === 'number' ? W.dayOf(t.created) : t.created));
  const done = all.filter(t => t.done && inP(t.doneDate));
  const planned = all.filter(t => inP(t.first || t.date));
  const overdueAtEnd = all.filter(t => open(t) && t.date && t.date <= to);
  const carried = all.filter(t => t.first && inP(t.first) && (t.done ? t.doneDate > t.first : t.date > t.first));
  const bySpace = k => ({ planned: planned.filter(t => (t.space || 'personal') === k).length, done: done.filter(t => (t.space || 'personal') === k).length });
  const mains = periodDays(from, to).map(x => all.find(t => t.main && (t.first === x || t.date === x || t.doneDate === x))).filter(Boolean);
  const perDay = periodDays(from, to).map(x => ({ date: x, v: done.filter(t => t.doneDate === x).length }));
  return { created: created.length, done: done.length, planned: planned.length, overdue: overdueAtEnd.length, carried: carried.length,
    personal: bySpace('personal'), work: bySpace('work'), mainsDone: mains.filter(t => t.done).length, mains: mains.length, perDay, doneList: done };
}
function faithPeriod(S, days) {
  const rec = days.filter(x => Array.isArray(S.days?.[x]?.prayers) && S.days[x].prayers.length);
  const perDay = days.map(x => ({ date: x, v: S.days?.[x] ? (S.days[x].prayers || []).length : null }));
  const habits = Object.entries(S.settings?.habits || {}).map(([k, name]) => ({ name, yes: days.filter(x => S.days?.[x]?.habits?.[k] === 'yes').length, recorded: days.filter(x => S.days?.[x]?.habits?.[k] != null).length }));
  return { recordedDays: rec.length, prayed: sum(rec.map(x => S.days[x].prayers.length)), possible: rec.length * 5, perDay, habits };
}
function bodyPeriod(S, days) {
  const vals = k => days.map(x => S.days?.[x]?.[k]).filter(v => v != null);
  const avg = xs => xs.length ? Math.round(sum(xs) / xs.length * 10) / 10 : null;
  const sleep = vals('sleep'), steps = vals('steps');
  return { sleepAvg: avg(sleep), sleepDays: sleep.length, stepsAvg: steps.length ? Math.round(sum(steps) / steps.length) : null, stepsDays: steps.length,
    workouts: days.filter(x => S.days?.[x]?.workout?.done).length, perDaySleep: days.map(x => ({ date: x, v: S.days?.[x]?.sleep ?? null })) };
}
function moneyPeriod(S, from, to) {
  const out = { wallets: null, months: [] };
  const mks = [...new Set(periodDays(from, to).map(monthKey))];
  out.months = mks.map(mk => { const m = monthMoney(S, mk); return { mk, income: m.income, extra: m.extra, spent: m.spent, payments: m.paidOwn, saved: m.toSavings, unpaid: (m.unpaid || []).length, owed: m.owed }; });
  const legacySpends = periodDays(from, to).flatMap(x => (S.days?.[x]?.spends || []).map(s => ({ ...s, date: x })));
  const byCat = new Map(); for (const s of legacySpends) byCat.set(s.c || 'other', (byCat.get(s.c || 'other') || 0) + (+s.a || 0));
  out.spent = sum(legacySpends.map(s => s.a)); out.byCategory = [...byCat].map(([c, v]) => ({ c, name: catOf({ c })[1], v: Math.round(v * 100) / 100 })).sort((a, b) => b.v - a.v);
  out.perDay = periodDays(from, to).map(x => ({ date: x, v: sum((S.days?.[x]?.spends || []).map(s => s.a)) }));
  if (W.walletsOn(S)) {
    const L = W.ledger(S);
    const at = d => W.activeWallets(S).map(w => ({ name: w.name, v: W.walletState(S, w.id, L, W.endOfDay(d) - 1).current }));
    const sp = W.spendingBy(S, from, to, L), inc = W.incomeBy(S, from, to, L), mv = W.transfersBy(S, from, to, L), rec = W.reconciliation(S, L);
    out.wallets = { opening: at(addDays(from, -1)), closing: at(to), spending: sp, income: inc.total, transfers: mv.total, transferCount: mv.list.length,
      history: W.balanceHistory(S, from, to, L), pending: rec.pendingTotal, unsorted: sp.unsorted, corrections: sum(rec.corrections.filter(f => f.date >= from && f.date <= to).map(f => f.a)) };
  }
  out.goals = Object.values(S.goals || {}).map(g => { const moves = (g.moves || []).filter(m => m.date >= from && m.date <= to); return { name: g.name, target: +g.target || 0, balance: goalBalance(g), added: sum(moves.map(m => m.a)) }; });
  out.debts = debtsDue(S.settings?.debts || [], monthKey(to)).map(d => ({ name: d.name, monthly: +d.monthly || 0, end: d.end || null, paid: S.months?.[monthKey(to)]?.paid?.[d.id] || null }));
  return out;
}
function progression(S, from, to) {
  const inP = Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k >= from && k <= to));
  const before = Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k < from));
  const t = totals(inP), L0 = levelOf(totalXP(before)), L1 = levelOf(totalXP(Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k <= to))));
  const kept = keptWeeks(Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k <= to))).length;
  return { xp: sum(Object.values(t)), byArea: Object.entries(AREAS).map(([k, name]) => ({ name, v: t[k] || 0 })), levelFrom: L0.l, levelTo: L1.l, tree: treeStage(kept), keptWeeks: kept };
}
function careerPeriod(S, from, to) {
  const inP = x => x && x >= from && x <= to;
  return { steps: Object.values(S.career || {}).filter(c => c.done && (!c.doneDate || inP(c.doneDate))), learning: (S.learning || []),
    done: tasksOf(S).filter(t => t.area === 'career' && t.done && inP(t.doneDate)), open: tasksOf(S).filter(t => t.area === 'career' && open(t)),
    items: S.careerItems || [] };
}
export function periodModel(S, from, to, today) {
  const days = periodDays(from, to);
  return { from, to, future: from > today, days, coverage: coverage(S, days.filter(x => x <= today)), tasks: tasksInPeriod(S, from, to),
    faith: faithPeriod(S, days), body: bodyPeriod(S, days), money: moneyPeriod(S, from, to), progress: progression(S, from, to), career: careerPeriod(S, from, to) };
}
export function weekModel(S, T, today) {
  const from = weekStart(T), to = addDays(from, 6), p = periodModel(S, from, to, today);
  const plan = S.weeks?.[from]?.priorities || [];
  const tasks = tasksOf(S).filter(t => !t.dropped && t.date >= from && t.date <= to);
  return { ...p, label: `Week of ${niceDate(from)}`, priorities: plan, personal: tasks.filter(t => (t.space || 'personal') === 'personal'), work: tasks.filter(t => t.space === 'work'),
    nextWeek: tasksOf(S).filter(t => open(t) && t.date > to && t.date <= addDays(to, 7)), unfinished: tasks.filter(open).filter(t => t.date <= (today < to ? today : to)), kind: from > today ? 'plan' : to < today ? 'review' : 'current' };
}
export function monthModel(S, mk, today) {
  const from = mk + '-01', to = mk + '-' + String(daysInMonth(mk)).padStart(2, '0'), prev = prevMonth(mk);
  const p = periodModel(S, from, to, today), q = periodModel(S, prev + '-01', prev + '-' + String(daysInMonth(prev)).padStart(2, '0'), today);
  const weeks = []; for (let d = weekStart(from); d <= to; d = addDays(d, 7)) weeks.push({ from: d, to: addDays(d, 6) });
  return { ...p, mk, label: monthName(mk), prev: q, prevLabel: monthName(prev), weeks: weeks.map(w => ({ ...w, tasksDone: p.tasks.perDay.filter(x => x.date >= w.from && x.date <= w.to).reduce((a, x) => a + x.v, 0),
    prayers: p.faith.perDay.filter(x => x.date >= w.from && x.date <= w.to && x.v != null).reduce((a, x) => a + x.v, 0),
    prayerDays: p.faith.perDay.filter(x => x.date >= w.from && x.date <= w.to && x.v != null).length })),
    next: { mk: monthKey(addDays(to, 1)), payments: debtsDue(S.settings?.debts || [], monthKey(addDays(to, 1))).map(d => ({ name: d.name, monthly: +d.monthly || 0, dueDay: d.dueDay })),
      tasks: tasksOf(S).filter(t => open(t) && t.date > to && t.date <= addDays(to, 31)) } };
}

/** The app link a QR code opens: only an address inside Level 27, never a record, amount or key.
 *  Signing in is still needed to see anything. */
export function appLink(base, kind, T) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(T) && !/^\d{4}-\d{2}$/.test(T)) throw new Error('Bad date');
  const path = kind === 'day' ? `#/plan/day/${T}` : kind === 'week' ? `#/plan/week` : `#/plan/month`;
  return String(base).replace(/[#?].*$/, '') + path;
}
export { DOW };
