// V6 Life Simulation, first prototype: "what if" for money, worked out from your own records and never written back.
// Deterministic: the same records and the same levers always give the same months. Nothing here saves to your data.
//
// How it works
// - The base is the same forecast the Money screen shows: your usual income, your spending pace per day, and the
//   payment plans that are still running. Each month starts from the month before.
// - Levers change that base: spend more or less per day, extra income each month, a one-off cost in a month, or a
//   monthly amount moved to savings (a transfer, so it lowers spendable money and raises savings by the same amount).
// - A range is shown, not just one line: the low and high come from your slowest and fastest spending month of the
//   last three. With fewer than two past months, the range is 15% either way and is labelled a guess.
// - It is a projection, not advice, and it says so on every result.
import { monthKey, nextMonth, daysInMonth, monthName } from '../core/time.js';
import { forecast, monthMoney, debtsDue, savingsTotal, goalBalance } from '../calc/money.js';
import { service } from '../calc/service.js';

export const LEVERS = { spendPerDay: [-2000, 2000], extraIncome: [0, 200000], savePerMonth: [0, 200000], oneOff: [0, 1000000], months: [3, 12] };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : 0));
const monthly = d => +d.monthly || 0, sum = xs => xs.reduce((a, b) => a + b, 0);

export function cleanLevers(l = {}) {
  const out = { spendPerDay: clamp(l.spendPerDay, LEVERS.spendPerDay), extraIncome: clamp(l.extraIncome, LEVERS.extraIncome), savePerMonth: clamp(l.savePerMonth, LEVERS.savePerMonth), months: Math.round(clamp(l.months ?? 6, LEVERS.months)) };
  if (l.oneOff && +l.oneOff.amount > 0 && /^\d{4}-\d{2}$/.test(l.oneOff.mk || '')) out.oneOff = { mk: l.oneOff.mk, amount: clamp(l.oneOff.amount, LEVERS.oneOff), label: String(l.oneOff.label || 'One-off cost').slice(0, 60) };
  return out;
}

// The base pace and its range, from the same figures as the Money screen.
export function basis(S, T) {
  const f = forecast(S, T), mk = monthKey(T), past = [];
  let k = mk; for (let i = 0; i < 3; i++) { k = prevKey(k); const m = monthMoney(S, k); if (m.total > 0) past.push(m.spent / daysInMonth(k)); }
  const guess = past.length < 2;
  const low = guess ? f.perDay * 0.85 : Math.min(...past), high = guess ? f.perDay * 1.15 : Math.max(...past);
  return { perDay: f.perDay, low: Math.min(low, f.perDay), high: Math.max(high, f.perDay), usualIncome: f.usualIncome, endThis: f.endThis, guess, basisMonths: f.basis };
}
const prevKey = mk => { const [y, m] = mk.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };

// Months ahead, starting next month. Each month: income, payments, spending, one-off, moved to savings, money at the end.
export function simulate(S, T, levers = {}) {
  const L = cleanLevers(levers), b = basis(S, T), debts = S.settings?.debts || [];
  const perDay = Math.max(0, b.perDay + L.spendPerDay), low = Math.max(0, b.low + L.spendPerDay), high = Math.max(0, b.high + L.spendPerDay);
  let mk = monthKey(T), carry = b.endThis, carryLow = b.endThis, carryHigh = b.endThis, savings = savingsTotal(S.goals);
  const months = [];
  for (let i = 0; i < L.months; i++) {
    mk = nextMonth(mk);
    const days = daysInMonth(mk), income = b.usualIncome + L.extraIncome, payments = sum(debtsDue(debts, mk).map(monthly));
    const oneOff = L.oneOff?.mk === mk ? L.oneOff.amount : 0, toSavings = L.savePerMonth;
    const start = Math.max(0, carry), startLow = Math.max(0, carryLow), startHigh = Math.max(0, carryHigh); // a shortfall isn't carried as debt
    const end = start + income - payments - perDay * days - oneOff - toSavings;
    const endWorst = startHigh + income - payments - high * days - oneOff - toSavings; // fastest spending
    const endBest = startLow + income - payments - low * days - oneOff - toSavings;    // slowest spending
    savings += toSavings;
    months.push({ mk, label: monthName(mk), income: Math.round(income), payments: Math.round(payments), spend: Math.round(perDay * days), oneOff, toSavings, end: Math.round(end), low: Math.round(Math.min(endWorst, endBest)), high: Math.round(Math.max(endWorst, endBest)), savings: Math.round(savings) });
    carry = end; carryLow = endBest; carryHigh = endWorst;
  }
  const short = months.find(m => m.end < 0), shortMaybe = months.find(m => m.low < 0);
  const notes = [
    `Based on ${b.basisMonths ? `your last ${b.basisMonths} month${b.basisMonths === 1 ? '' : 's'}` : 'this month only'}: about ${Math.round(b.perDay).toLocaleString('en-US')} EGP a day and ${Math.round(b.usualIncome).toLocaleString('en-US')} EGP coming in each month.`,
    b.guess ? 'With less than two months of history, the range is a guess of 15% either way.' : 'The range runs from your slowest to your fastest spending month of the last three.',
    'A projection from your records, not advice. It changes nothing in your data.'
  ];
  return { levers: L, basis: b, perDay, months, short: short?.mk || null, shortMaybe: shortMaybe?.mk || null, savingsEnd: months.at(-1)?.savings ?? savingsTotal(S.goals), notes };
}

// Two scenarios side by side, at the last month.
export function compare(S, T, a, b) {
  const A = simulate(S, T, a), B = simulate(S, T, { ...b, months: A.levers.months });
  const la = A.months.at(-1), lb = B.months.at(-1);
  return { a: A, b: B, endDiff: lb.end - la.end, savingsDiff: lb.savings - la.savings };
}

// A savings goal: the monthly amount that reaches it by its date, and the month it's reached at a set amount.
export function goalWhatIf(g, T, perMonth) {
  const bal = goalBalance(g), left = Math.max(0, (+g.target || 0) - bal);
  if (!left) return { left: 0, done: true };
  let need = null;
  if (g.date && g.date > T) { let n = 0, k = monthKey(T); while (k < monthKey(g.date)) { k = nextMonth(k); n++; } need = Math.ceil(left / Math.max(1, n)); }
  let reach = null;
  if (+perMonth > 0) { let k = monthKey(T), got = 0, n = 0; while (got < left && n < 240) { k = nextMonth(k); got += +perMonth; n++; } reach = n < 240 ? k : null; }
  return { left, need, reach, done: false };
}


// ---- time: the countdown with extra time added or taken away ----
// Uses the same service count as Today. Extra days move the end date; long days keep their weekdays.
export function countdownWhatIf(S, T, extraDays = 0) {
  const cd = S.settings?.countdown; if (!cd?.date) return null;
  const n = Math.round(Math.max(-60, Math.min(120, +extraDays || 0)));
  const base = service(cd, S.settings.longDays || [], T), d = new Date(cd.date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  const date = d.toISOString().slice(0, 10), next = service({ ...cd, date }, S.settings.longDays || [], T);
  return { extraDays: n, from: cd.date, to: date, left: next.left, leftBefore: base.left, longDaysLeft: next.futureDays, longDaysBefore: base.futureDays, pc: next.pc, pcBefore: base.pc };
}

// ---- learning: finish dates from the hours you expect are left and the hours a week you can give ----
// Nothing is guessed: with no hours typed for an item, it gets no date.
export function learningWhatIf(items, T, hoursPerWeek, hoursLeft = {}) {
  const hpw = Math.max(0, Math.min(80, +hoursPerWeek || 0)), open = (items || []).filter(x => x.status !== 'done' && (+x.progress || 0) < 1);
  let t = 0; const out = [];
  for (const x of open) {
    const h = +hoursLeft[x.id];
    if (!(h > 0) || !hpw) { out.push({ id: x.id, name: x.name, date: null }); continue; }
    t += h; const days = Math.ceil(t / hpw * 7), d = new Date(T + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days);
    out.push({ id: x.id, name: x.name, hours: h, date: d.toISOString().slice(0, 10), weeks: Math.round(t / hpw * 10) / 10 });
  }
  return out; // one after another, in the order they're listed
}

// ---- hand-off to the Personal Agent: drafts only, opened in the builder for you to check and save ----
// Nothing is saved from here. The drafts only use actions that add nothing to your records.
export function agentDrafts(S, T, lv) {
  const r = simulate(S, T, lv), out = [], l = cleanLevers(lv);
  if (l.savePerMonth > 0) out.push({ why: `You tried moving ${Math.round(l.savePerMonth).toLocaleString('en-US')} EGP to savings each month.`,
    auto: { name: 'Savings reminder', trigger: { type: 'monthly', monthday: 1, time: '10:00' }, actions: [{ type: 'remind', text: `Move ${Math.round(l.savePerMonth).toLocaleString('en-US')} EGP to savings.` }], mode: 'ask' } });
  const lowest = Math.min(...r.months.map(m => m.low)), limit = Math.max(500, Math.round(Math.max(0, lowest) / 500) * 500 || 1000);
  if (r.short || r.shortMaybe || lowest < 3000) out.push({ why: r.short ? 'At this pace a month ends below zero.' : 'At this pace money gets tight in some months.',
    auto: { name: 'Money running low', trigger: { type: 'money_low', amount: limit }, actions: [{ type: 'remind', text: `Money left this month is below ${limit.toLocaleString('en-US')} EGP.` }], mode: 'ask' } });
  return out;
}
