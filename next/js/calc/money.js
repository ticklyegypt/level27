// Money rules, kept from V1 and approved by you:
// money that comes in from the 25th counts for next month; what's left carries over (never below 0);
// a payment comes off only when you mark it "Paid now"; Money left = your last report minus spends logged after it,
// with the expected figure (worked out from your logs) shown beside it.
import { monthKey, nextMonth, prevMonth, addDays, daysInMonth, diffDays } from '../core/time.js';
import { sum, avg } from '../core/format.js';
export const CATS = [['food', 'Food', '#EA580C'], ['transport', 'Transport', '#0EA5E9'], ['shopping', 'Shopping', '#7C3AED'], ['bills', 'Bills', '#0F9D6E'], ['fun', 'Fun', '#D97706'], ['other', 'Other', '#64748B'], ['unsorted', 'Not sorted yet', '#94A3B8']];
/** The categories you pick from. "Not sorted yet" is only set by the reconciliation center, for spending you'll place later. */
export const PICK_CATS = CATS.filter(c => c[0] !== 'unsorted');
export const catOf = x => CATS.find(c => c[0] === x?.c) || CATS[5];
export const isLate = s => +s.slice(8) >= 25;
export const incomeMonthFor = s => isLate(s) ? nextMonth(monthKey(s)) : monthKey(s);
export const waitDays = p => p < 500 ? 2 : p <= 3000 ? 7 : 30;
const monthly = d => +(d.monthly ?? d.amount) || 0;

export function debtsDue(debts, mk) { return debts.filter(d => (!d.end || d.end >= mk) && (!d.start || d.start <= mk)); }
export function spendsIn(days, mk) { return Object.values(days).filter(d => d.date && monthKey(d.date) === mk).flatMap(d => (d.spends || []).map(x => ({ ...x, date: d.date }))); }
/** Money that came in during the month besides the month's own money (freelance, a gift, a refund). It counts on its own date. */
// A salary logged into a wallet shows where the money arrived. It is already this month's money (set with the 25th rule),
// so it is never counted again as extra money.
export function incomesIn(days, mk) { return Object.values(days).filter(d => d.date && monthKey(d.date) === mk).flatMap(d => (d.incomes || []).filter(x => x.kind !== 'salary').map(x => ({ ...x, date: d.date }))); }
/** How a payment was settled: from this month's money (comes off), or before the month's money was set (doesn't come off again). */
export const PAID_HOW = { own: 'From this month\u2019s money', before: 'Settled before this month\u2019s money was set' };
// Legacy rule from V1: money set late in its own month, with next month still empty, belongs to next month.
function movedOut(months, mk) { const m = months[mk]; return !!(m && m.start != null && m.setAt && monthKey(m.setAt) === mk && isLate(m.setAt) && months[nextMonth(mk)]?.start == null); }
export function incomeOf(months, mk) { const m = months[mk]; let v = m && m.start != null && !movedOut(months, mk) ? +m.start : 0; const p = prevMonth(mk); if (movedOut(months, p)) v += +months[p].start; return v; }

// Savings goals keep their own ledger of transfers. Putting money in is a transfer, never spending.
// A goal's balance = what was already saved before it was tracked (opening) + every transfer in - every transfer out.
// A month only sees the transfers dated in it, so a transfer counts once: in the goal's balance and in that month's spendable money.
export const goalMoves = g => Array.isArray(g?.moves) ? g.moves : [];
export const goalBalance = g => Math.round((+g?.opening || 0) + sum(goalMoves(g).map(m => +m.a || 0)));
export const savingsTotal = goals => sum(Object.values(goals || {}).map(goalBalance));
export function transfersIn(goals, mk) {
  const list = Object.entries(goals || {}).flatMap(([gid, g]) => goalMoves(g).filter(m => m.date && monthKey(m.date) === mk).map(m => ({ ...m, gid })));
  return { list, toSavings: sum(list.filter(m => m.a > 0).map(m => m.a)), fromSavings: sum(list.filter(m => m.a < 0).map(m => -m.a)) };
}
/** Add a transfer to a goal. Positive moves money into the goal, negative takes it out. The id makes a repeat of the same transfer a no-op. */
export function addMove(g, move) {
  g.moves = goalMoves(g);
  if (g.moves.some(m => m.id === move.id)) return false;
  if (move.a < 0 && goalBalance(g) + move.a < 0) throw new Error('more than the goal holds');
  g.moves.push(move); return true;
}

/** Everything about one month's money. */
export function monthMoney(S, mk, depth = 0) {
  const { months, days } = S, debts = S.settings?.debts || [];
  const income = incomeOf(months, mk);
  let carry = 0;
  if (depth < 24 && Object.keys(months).some(k => k < mk)) { const pm = monthMoney(S, prevMonth(mk), depth + 1); if (pm.total > 0) carry = Math.max(0, Math.round(pm.left ?? pm.expected)); }
  const extras = incomesIn(days, mk), extra = sum(extras.map(x => x.a));
  const total = income + carry + extra, spends = spendsIn(days, mk), spent = sum(spends.map(x => x.a));
  const paid = months[mk]?.paid || {}, due = debtsDue(debts, mk);
  const details = months[mk]?.paidDetails || {};
  const paidRows = Object.entries(paid).filter(([,how])=>how==='own').map(([id])=>({id,a:details[id]?.a ?? monthly(debts.find(d=>d.id===id)||{}),date:details[id]?.date,t:details[id]?.t}));
  const paidOwn = sum(paidRows.map(x=>x.a));
  const tr = transfersIn(S.goals, mk), toSavings = tr.toSavings, fromSavings = tr.fromSavings, saved = toSavings - fromSavings;
  const unpaid = due.filter(d => !paid[d.id]);
  const owed = sum(unpaid.map(monthly));
  const expected = total - paidOwn - spent - saved;
  const reports = Object.values(days).filter(d => d.date && monthKey(d.date) === mk && d.moneyLeft != null).sort((a, b) => a.date < b.date ? 1 : -1);
  const last = reports[0] || null;
  // Spends count against the report when they came after it: a later day, or the same day at a later time.
  const after = x => x.date > last.date || (x.date === last.date && last.moneyLeftAt != null && (x.t || 0) > last.moneyLeftAt);
  // Transfers to or from savings after the report move money in or out of what's spendable, just like spends.
  // Money that came in after the report adds to it.
  const left = last ? last.moneyLeft - sum(spends.filter(after).map(x => x.a)) - sum(tr.list.filter(after).map(m => m.a)) + sum(extras.filter(after).map(x => x.a)) - sum(paidRows.filter(x=>x.date&&after(x)).map(x=>x.a)) : null;
  return { mk, income, carry, extra, extras, total, spends, spent, paidOwn, saved, toSavings, fromSavings, transfers: tr.list, unpaid, owed, expected, last, left, gap: left != null ? expected - left : null };
}

/** The money-left figure shown everywhere: the actual one when you've reported, else the expected one, labelled as such. */
export const moneyLeft = mm => mm.left != null ? { value: mm.left, kind: 'actual' } : { value: mm.expected, kind: 'expected' };

export function dailyAllowance(mm, T) { const daysLeft = diffDays(T, nextMonth(monthKey(T)) + '-01'); const base = moneyLeft(mm).value - mm.owed; return { daysLeft, perDay: daysLeft > 0 ? base / daysLeft : 0, base }; }

/** Projections only: built from your average daily spending, your usual income and your payments. */
export function forecast(S, T) {
  const mk = monthKey(T), mm = monthMoney(S, mk);
  const past = [1, 2, 3].map(i => { let k = mk; for (let j = 0; j < i; j++) k = prevMonth(k); return monthMoney(S, k); }).filter(m => m.total > 0);
  const dom = +T.slice(8), perDaySoFar = mm.spent / Math.max(1, dom);
  const pastPerDay = past.map(m => m.spent / daysInMonth(m.mk));
  // In the first week one big purchase would skew the pace, so use past months only until day 7.
  const perDay = (dom >= 7 || !past.length) ? (avg([perDaySoFar, ...pastPerDay]) ?? perDaySoFar) : avg(pastPerDay);
  const usualIncome = avg(past.map(m => m.income)) ?? mm.income;
  const { daysLeft } = dailyAllowance(mm, T);
  const endThis = moneyLeft(mm).value - mm.owed - perDay * daysLeft;
  const debts = S.settings?.debts || [];
  const steps = []; let carry = Math.max(0, endThis), k = mk;
  for (let i = 1; i <= 3; i++) { k = nextMonth(k); const pay = sum(debtsDue(debts, k).map(monthly)); const end = carry + usualIncome - pay - perDay * daysInMonth(k); steps.push({ mk: k, income: usualIncome, payments: pay, spend: perDay * daysInMonth(k), end }); carry = Math.max(0, end); }
  return { perDay, usualIncome, endThis, daysLeft, next: steps[0], threeAhead: steps[2], steps, basis: past.length };
}

export function debtStatus(S, d, mk) {
  const history = Object.entries(S.months).filter(([, m]) => m.paid?.[d.id]).map(([k, m]) => ({ mk: k, how: m.paid[d.id] })).sort((a, b) => a.mk < b.mk ? 1 : -1);
  const monthsLeft = d.end ? Math.max(0, (+d.end.slice(0, 4) - +mk.slice(0, 4)) * 12 + (+d.end.slice(5) - +mk.slice(5)) + (S.months[mk]?.paid?.[d.id] ? 0 : 1)) : null;
  const remaining = monthsLeft != null ? monthsLeft * monthly(d) : null;
  return { history, monthsLeft, remaining, monthly: monthly(d), done: monthsLeft === 0, paidThisMonth: S.months[mk]?.paid?.[d.id] || null };
}

export function goalPlan(g, T) { const bal = goalBalance(g), left = Math.max(0, (+g.target || 0) - bal); const months = g.date ? Math.max(1, Math.ceil(diffDays(T, g.date) / 30.44)) : null; return { left, pc: g.target ? Math.min(1, bal / g.target) : 0, balance: bal, perMonth: months ? left / months : null, months }; }

export function iceTotals(ice) { const xs = Object.values(ice); const waiting = xs.filter(x => x.status === 'wait'); return { waiting: waiting.length, waitingValue: sum(waiting.map(x => x.price)), savedByDropping: sum(xs.filter(x => x.status === 'dropped').map(x => x.price)), bought: sum(xs.filter(x => x.status === 'bought').map(x => x.price)) }; }

export function periodTotals(S, months) { const ms = months.map(k => monthMoney(S, k)); return { income: sum(ms.map(m => m.income)), spent: sum(ms.map(m => m.spent)), payments: sum(ms.map(m => m.paidOwn)), saved: sum(ms.map(m => m.saved)), months: ms }; }
export const lastMonths = (mk, n) => { const out = [mk]; for (let i = 1; i < n; i++) out.unshift(prevMonth(out[0])); return out; };

const wk = s => { const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8))).getUTCDay(); return addDays(s, -((d + 1) % 7)); }; // weeks run Saturday to Friday
/** Where the money goes: each category this month beside its usual amount (the average of up to 3 earlier months with spending), weeks, weekdays and the biggest spends. */
export function spendingStats(S, mk, T) {
  const mm = monthMoney(S, mk), before = [1, 2, 3].map(i => { let k = mk; for (let j = 0; j < i; j++) k = prevMonth(k); return k; }).map(k => ({ k, sp: spendsIn(S.days, k) })).filter(x => x.sp.length);
  const cats = CATS.map(([k, l, c]) => { const v = sum(mm.spends.filter(x => (x.c || 'other') === k).map(x => x.a)), usual = before.length ? sum(before.map(b => sum(b.sp.filter(x => (x.c || 'other') === k).map(x => x.a)))) / before.length : null; return { k, label: l, color: c, v, usual }; }).filter(x => x.v > 0 || x.usual);
  const upto = T && monthKey(T) === mk ? +T.slice(8) : daysInMonth(mk);
  const weeks = []; for (const x of mm.spends) { const w0 = wk(x.date), w = w0 < mk + '-01' ? mk + '-01' : w0, e = weeks.find(y => y.from === w) || (weeks.push({ from: w, v: 0, n: 0 }), weeks[weeks.length - 1]); e.v += x.a; e.n++; } weeks.sort((a, b) => a.from.localeCompare(b.from));
  const all = [...before.flatMap(b => b.sp), ...mm.spends], days = new Map(); for (const x of all) days.set(x.date, (days.get(x.date) || 0) + x.a);
  const byDow = [6, 0, 1, 2, 3, 4, 5].map(d => { const ds = [...days.entries()].filter(([x]) => new Date(Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8))).getUTCDay() === d).map(([, v]) => v); return { d, avg: ds.length ? sum(ds) / ds.length : 0, n: ds.length }; });
  const biggest = [...mm.spends].sort((a, b) => b.a - a.a).slice(0, 3);
  return { mk, spent: mm.spent, perDay: mm.spent / Math.max(1, upto), cats, weeks, byDow, biggest, basis: before.length, count: mm.spends.length };
}

/** Day by day to the end of the month (today included, as in the forecast): money left now, minus your usual daily spending, minus each unsettled payment on its due day (one past its day comes off today). A projection only. */
export function cashflow(S, T) {
  const mk = monthKey(T), mm = monthMoney(S, mk), f = forecast(S, T), last = daysInMonth(mk), dom = +T.slice(8);
  let bal = moneyLeft(mm).value; const pts = [], dueOn = d => mm.unpaid.filter(x => Math.max(dom, Math.min(last, +x.dueDay || dom)) === d);
  let low = { v: Infinity, date: T };
  for (let d = dom; d <= last; d++) { const date = `${mk}-${String(d).padStart(2, '0')}`, pay = sum(dueOn(d).map(monthly)); bal -= pay + f.perDay; pts.push({ date, v: bal, pay, pays: dueOn(d).map(x => x.name) }); if (bal < low.v) low = { v: bal, date }; }
  return { pts, low, start: moneyLeft(mm).value, perDay: f.perDay, end: pts[pts.length - 1]?.v ?? bal };
}

