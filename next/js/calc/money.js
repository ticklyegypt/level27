// Money rules, kept from V1 and approved by you:
// money that comes in from the 25th counts for next month; what's left carries over (never below 0);
// a payment comes off only when you mark it "Paid now"; Money left = your last report minus spends logged after it,
// with the expected figure (worked out from your logs) shown beside it.
import { monthKey, nextMonth, prevMonth, addDays, daysInMonth, diffDays } from '../core/time.js';
import { sum, avg } from '../core/format.js';
export const CATS = [['food', 'Food', '#EA580C'], ['transport', 'Transport', '#0EA5E9'], ['shopping', 'Shopping', '#7C3AED'], ['bills', 'Bills', '#0F9D6E'], ['fun', 'Fun', '#D97706'], ['other', 'Other', '#64748B']];
export const catOf = x => CATS.find(c => c[0] === x?.c) || CATS[5];
export const isLate = s => +s.slice(8) >= 25;
export const incomeMonthFor = s => isLate(s) ? nextMonth(monthKey(s)) : monthKey(s);
export const waitDays = p => p < 500 ? 2 : p <= 3000 ? 7 : 30;
const monthly = d => +(d.monthly ?? d.amount) || 0;

export function debtsDue(debts, mk) { return debts.filter(d => (!d.end || d.end >= mk) && (!d.start || d.start <= mk)); }
export function spendsIn(days, mk) { return Object.values(days).filter(d => d.date && monthKey(d.date) === mk).flatMap(d => (d.spends || []).map(x => ({ ...x, date: d.date }))); }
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
  const total = income + carry, spends = spendsIn(days, mk), spent = sum(spends.map(x => x.a));
  const paid = months[mk]?.paid || {}, due = debtsDue(debts, mk);
  const paidOwn = sum(due.filter(d => paid[d.id] === 'own').map(monthly));
  const tr = transfersIn(S.goals, mk), toSavings = tr.toSavings, fromSavings = tr.fromSavings, saved = toSavings - fromSavings;
  const unpaid = due.filter(d => !paid[d.id]);
  const owed = sum(unpaid.map(monthly));
  const expected = total - paidOwn - spent - saved;
  const reports = Object.values(days).filter(d => d.date && monthKey(d.date) === mk && d.moneyLeft != null).sort((a, b) => a.date < b.date ? 1 : -1);
  const last = reports[0] || null;
  // Spends count against the report when they came after it: a later day, or the same day at a later time.
  const after = x => x.date > last.date || (x.date === last.date && (x.t || 0) > (last.moneyLeftAt || 0));
  // Transfers to or from savings after the report move money in or out of what's spendable, just like spends.
  const left = last ? last.moneyLeft - sum(spends.filter(after).map(x => x.a)) - sum(tr.list.filter(after).map(m => m.a)) : null;
  return { mk, income, carry, total, spends, spent, paidOwn, saved, toSavings, fromSavings, transfers: tr.list, unpaid, owed, expected, last, left, gap: left != null ? expected - left : null };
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
