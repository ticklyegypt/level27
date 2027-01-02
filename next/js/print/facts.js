// Level 27 Command Book: the facts behind each printed figure, worked out the same way the app does.
// Every figure says what kind it is, so a printed page never passes a guess off as a fact:
//   - counted:     a balance you counted (a wallet check);
//   - reconciled:  a count whose difference is zero, matched or explained;
//   - calculated:  a count (or the opening balance) plus the entries after it;
//   - estimated:   the latest known balance, printed for a date that hasn't happened yet (not a forecast);
//   - unknown:     a figure for a date that hasn't happened, or a record that was never kept. Never printed as 0.
// Nothing here changes a record.
import { addDays, monthKey, diffDays } from '../core/time.js';
import { totalXP, levelOf } from '../calc/xp.js';
import { monthMoney, debtsDue, catOf } from '../calc/money.js';
import * as W from '../calc/wallets.js';

export const KIND_LABEL = { counted: 'Counted', reconciled: 'Reconciled', calculated: 'Calculated', estimated: 'Estimated', unknown: 'Unknown' };
export const KIND_MARK = { counted: 'C', reconciled: 'R', calculated: 'K', estimated: 'E', unknown: '?' };
export const KIND_HELP = {
  counted: 'you counted it, and it differs from your entries by an amount not explained yet',
  reconciled: 'you counted it and it matches your entries, or the difference is explained',
  calculated: 'your last count (or opening balance) plus the entries since then',
  estimated: 'the latest known balance, for a date that hasn\u2019t happened yet; not a forecast',
};
const sum = xs => Math.round(xs.reduce((a, b) => a + (+b || 0), 0) * 100) / 100;
const created = t => typeof t.created === 'number' ? (t.created > 0 ? W.dayOf(t.created) : null) : (t.created || null);
const live = S => Object.entries(S.tasks || {}).filter(([, t]) => t && !t.deleted).map(([id, t]) => ({ id, ...t }));

/** A wallet's balance on a date, with its kind. `until` is the end of that day for a past date, now for today. */
export function walletBalance(S, id, T, today, L = W.ledger(S)) {
  const when = T < today ? 'past' : T === today ? 'today' : 'future';
  const until = when === 'past' ? W.endOfDay(T) - 1 : Infinity;
  const def = W.wallets(S).find(w => w.id === id);
  if (def && +def.since > until) return { id, name: def.name, v: null, kind: 'unknown', since: def.sinceDate || null, countedOn: null, unexplained: 0 }; // not set up yet then
  const st = W.walletState(S, id, L, until), last = st.lastCheck;
  const after = last ? W.movements(L, id).some(m => m.at > last.at && m.at <= until) : true;
  const lastDiff = last ? st.diffs.at(-1) : null;
  let kind = !last || after ? 'calculated' : lastDiff && lastDiff.diff !== 0 ? 'counted' : 'reconciled';
  if (when === 'future') kind = 'estimated';
  return { id, name: st.name, v: st.current, kind, since: last ? last.date : (W.wallets(S).find(w => w.id === id)?.sinceDate || null),
    countedOn: last ? last.date : null, unexplained: lastDiff && lastDiff.diff !== 0 && !lastDiff.later ? lastDiff.diff : 0 };
}

/** Balances at the start of a day (the end of the day before), each with its kind. */
export function openingBalances(S, T, today, L = W.ledger(S)) {
  if (T > today) return null; // a future morning's balance isn't known yet
  return W.activeWallets(S).map(w => walletBalance(S, w.id, addDays(T, -1), today, L));
}

/** The money entries of one day, once each, from the same ledger the app uses. Older entries without a wallet say so. */
export function dayEntries(S, T, today, L = W.ledger(S)) {
  if (T > today) return null;
  const f = W.dayFigures(S, T, L), wn = id => id ? W.walletName(S, id) : W.UNSPECIFIED;
  return {
    spends: f.spends.sort((a, b) => a.at - b.at).map(x => ({ id: x.id, n: x.n, cat: catOf(x)[1], wallet: wn(x.w), a: x.a, unsorted: x.c === W.UNSORTED })),
    incomes: f.incomes.sort((a, b) => a.at - b.at).map(x => ({ id: x.id, n: x.n, wallet: wn(x.w), a: x.a })),
    moves: f.moves.sort((a, b) => a.at - b.at).map(x => ({ id: x.id, from: wn(x.from), to: wn(x.to), a: x.a })),
    checks: L.checks.filter(c => c.date === T).sort((a, b) => a.at - b.at).map(c => ({ wallet: wn(c.w), v: c.v, at: c.at })),
    spent: f.spent, income: f.income, moved: f.moved, unsorted: f.unsorted,
  };
}

/**
 * What happened to the tasks of a period, in rows that never overlap, so "done" can never exceed "planned":
 *   carried:   planned before the period and still open when it began;
 *   added:     made during the period;
 *   scheduled: planned for a date in the period, made before it;
 *   ahead:     planned for after the period but done in it;
 *   undated:   done in the period with no date.
 * Past periods count a task as done only if it was done by the end of the period.
 */
export function taskStats(S, from, to, today) {
  const end = to < today ? to : today, all = live(S).filter(t => !t.dropped || t.doneDate);
  const doneBy = (t, d) => !!t.done && !!t.doneDate && t.doneDate <= d;
  const openAt = (t, d) => !doneBy(t, addDays(d, -1)) && !(t.dropped && !t.doneDate);
  const rows = { carried: [], added: [], scheduled: [], ahead: [], undated: [] };
  for (const t of all) {
    const first = [t.first, t.date].filter(Boolean).sort()[0] || null, made = created(t), doneIn = doneBy(t, end) && t.doneDate >= from;
    if (t.archived && !t.done) continue;
    if (first && first < from && (!made || made < from) && openAt(t, from)) rows.carried.push(t);
    else if (made && made >= from && made <= end) rows.added.push(t);
    else if (first && first >= from && first <= to) rows.scheduled.push(t);
    else if (doneIn && first && first > to) rows.ahead.push(t);
    else if (doneIn && !first) rows.undated.push(t);
  }
  const doneOf = xs => xs.filter(t => doneBy(t, end) && t.doneDate >= from);
  const movedOut = xs => xs.filter(t => !doneBy(t, end) && !t.dropped && t.date && t.date > to);
  const letGo = xs => xs.filter(t => t.dropped);
  const row = (k, label) => { const xs = rows[k], d = doneOf(xs); return { key: k, label, count: xs.length, done: d.length, open: xs.length - d.length - letGo(xs).length, movedOut: movedOut(xs).length, letGo: letGo(xs).length, tasks: xs }; };
  const list = [row('scheduled', 'Planned for this period'), row('carried', 'Carried over from earlier'), row('added', 'Added during the period'), row('ahead', 'Done ahead of their date'), row('undated', 'Done, with no date')];
  const count = sum(list.map(r => r.count)), done = sum(list.map(r => r.done));
  return { from, to, partial: to > today, future: from > today, rows: list, count, done, open: sum(list.map(r => r.open)), movedOut: sum(list.map(r => r.movedOut)),
    rate: count ? done / count : null, doneTasks: list.flatMap(r => doneOf(r.tasks)) };
}

/** XP and level as they stood at the end of a date, from the days up to it only. */
export function levelAt(S, T) {
  const days = Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k <= T)), xp = totalXP(days);
  return { xp, level: levelOf(xp).l, that: sum(Object.values(S.days?.[T]?.xp || {})) };
}

/** A savings goal's balance at the end of a date: its opening plus the moves dated up to then. */
export function goalAt(g, T) {
  const moves = (g.moves || []).filter(m => m.date && m.date <= T);
  const undated = (g.moves || []).some(m => !m.date);
  return { name: g.name, target: +g.target || 0, v: sum([+g.opening || 0, ...moves.map(m => m.a)]), exact: !undated };
}

/** The month's payments and where each stood on a date. A payment counts only once you marked it settled. */
export function paymentsAt(S, T) {
  const mk = monthKey(T), paid = S.months?.[mk]?.paid || {}, det = S.months?.[mk]?.paidDetails || {};
  return debtsDue(S.settings?.debts || [], mk).map(d => {
    const how = paid[d.id], on = det[d.id]?.date || null;
    const state = !how ? 'open' : on && on > T ? 'open' : on ? 'settled' : 'settled-undated';
    return { id: d.id, name: d.name, amount: +d.monthly || 0, dueDay: d.dueDay || null, state, on };
  });
}

/** Canonical money figures for a period, only up to today. Days after today are unknown, never zero. */
export function periodMoney(S, from, to, today, L = W.ledger(S)) {
  const end = to < today ? to : today;
  if (from > today) return { known: false, from, to, end: null };
  const mks = []; for (let mk = monthKey(from); mk <= monthKey(end); mk = monthKey(addDays(mk + '-28', 7))) mks.push(mk);
  const spendsAll = L.spends.filter(x => x.date >= from && x.date <= end);
  const out = { known: true, from, to, end, partial: end < to,
    spent: sum(spendsAll.map(x => x.a)), income: sum(L.incomes.filter(x => x.date >= from && x.date <= end).map(x => x.a)),
    months: mks.map(mk => ({ mk, ...pick(monthMoney(S, mk)) })) };
  if (W.walletsOn(S)) {
    const sp = W.spendingBy(S, from, end, L), mv = W.transfersBy(S, from, end, L), inc = W.incomeBy(S, from, end, L);
    out.wallets = { spending: sp, transfers: mv, income: inc,
      opening: openingBalances(S, from, today, L), closing: W.activeWallets(S).map(w => walletBalance(S, w.id, end, today, L)),
      checks: L.checks.filter(c => c.date >= from && c.date <= end), fixes: L.fixes.filter(x => x.date >= from && x.date <= end) };
  }
  return out;
}
const pick = m => ({ income: m.income, carry: m.carry, extra: m.extra, spent: m.spent, paidOwn: m.paidOwn, saved: m.saved, owed: m.owed, total: m.total, left: m.left, expected: m.expected });

/** Checks the printed money figures against the app's own engine. Returns a list of mismatches (empty when all agree). */
export function verifyMoney(S, from, to, today) {
  const L = W.ledger(S), p = periodMoney(S, from, to, today, L), bad = [];
  if (!p.known) return bad;
  const direct = sum(Object.values(S.days || {}).filter(d => d.date >= from && d.date <= p.end).flatMap(d => (d.spends || []).map(x => x.a)));
  if (Math.abs(direct - p.spent) > 0.005) bad.push(`spending ${p.spent} vs records ${direct}`);
  if (p.wallets) {
    if (Math.abs(p.wallets.spending.total - p.spent) > 0.005) bad.push('wallet spending vs total spending');
    const cats = sum(p.wallets.spending.byCategory.map(x => x.v)), ws = sum(p.wallets.spending.byWallet.map(x => x.v));
    if (Math.abs(cats - p.spent) > 0.005) bad.push('categories do not add up'); if (Math.abs(ws - p.spent) > 0.005) bad.push('wallets do not add up');
  }
  for (const m of p.months) if (m.mk >= monthKey(from) && monthKey(p.end) === m.mk && from === m.mk + '-01' && p.end === to) {
    const mm = monthMoney(S, m.mk); if (Math.abs(mm.spent - p.spent) > 0.005) bad.push(`month ${m.mk} spent ${mm.spent} vs ${p.spent}`);
  }
  return bad;
}

/**
 * Observations for a report, each with the evidence it rests on. An observation is made only when there are enough
 * records; otherwise the report says what is missing. Nothing here is a judgement or advice.
 */
export function observations(cur, prev, days) {
  const out = [], short = [];
  const need = (n, have, what) => { if (have < n) { short.push(`${what}: ${have} of the ${n} days needed`); return false; } return true; };
  const t = cur.tasks, tp = prev?.tasks;
  if (t && t.count >= 5) {
    out.push({ text: `You finished ${t.done} of the ${t.count} tasks you had this period (${Math.round(t.rate * 100)}%).`, evidence: 'Task records: planned, carried over and added tasks, counted once each.' });
    if (tp && tp.count >= 5 && Math.abs(t.rate - tp.rate) >= 0.1) out.push({ text: `That is ${t.rate > tp.rate ? 'higher' : 'lower'} than the ${Math.round(tp.rate * 100)}% of the period before.`, evidence: `${tp.done} of ${tp.count} tasks the period before.` });
    const c = t.rows.find(r => r.key === 'carried');
    if (c && c.count >= 3) out.push({ text: `${c.count} tasks came over from earlier; ${c.done} of them were finished.`, evidence: 'Tasks planned before the period and still open when it began.' });
  } else short.push('Tasks: fewer than 5 in the period');
  const sp = cur.spendByDow;
  if (sp && need(14, sp.days, 'Spending by weekday')) {
    const top = [...sp.avg].filter(x => x.n >= 2).sort((a, b) => b.v - a.v)[0];
    if (top) out.push({ text: `Spending was highest on ${top.day}s, at ${top.fmt} on average.`, evidence: `${top.n} ${top.day}s with spending recorded.`, money: true });
  }
  const sl = cur.sleep;
  if (sl && need(10, sl.days, 'Sleep')) out.push({ text: `You recorded an average of ${sl.avg} hours of sleep.`, evidence: `${sl.days} nights recorded out of ${days}.` });
  const pr = cur.prayers;
  if (pr && need(10, pr.days, 'Prayers')) out.push({ text: `On the ${pr.days} days you recorded, you marked ${pr.prayed} of ${pr.possible} prayers.`, evidence: 'Days with no record are left out, not counted as missed.' });
  if (cur.unexplained && cur.unexplained.count) out.push({ text: `${cur.unexplained.count} wallet ${cur.unexplained.count === 1 ? 'count differs' : 'counts differ'} from the entries and ${cur.unexplained.count === 1 ? 'is' : 'are'} not explained yet.`, evidence: 'Wallet checks with a difference left open.', money: true });
  return { list: out, short };
}

/** Suggestions for the next period, each from a record, labelled as suggestions, never decisions. */
export function suggestions(S, to, today) {
  const out = [], nx = addDays(to, 1), horizon = addDays(to, 31);
  const open = live(S).filter(t => !t.done && !t.dropped && !t.archived);
  for (const t of open.filter(t => t.priority === 'high').slice(0, 3)) out.push({ text: `Finish “${t.title}”`, why: t.date ? `high priority, planned for ${t.date}` : 'high priority, still open' });
  for (const p of Object.values(S.projects || {}).filter(p => p.status === 'active' && p.target && p.target <= horizon && p.target >= nx).slice(0, 2)) out.push({ text: `Move “${p.name}” forward`, why: `its target date is ${p.target}` });
  for (const g of Object.values(S.goals || {}).filter(g => g.date && g.target)) {
    const bal = goalAt(g, to).v, left = g.target - bal, months = Math.max(1, Math.ceil(diffDays(to, g.date) / 30.44));
    if (left > 0 && months <= 12) out.push({ text: `Keep saving for “${g.name}”`, why: `${months} month${months === 1 ? '' : 's'} to its date`, amount: left / months, amountLabel: 'a month to reach it on time' });
  }
  return out.slice(0, 8);
}

// ---------- one period (a week, a month or any range), for the weekly book and the reports
import { totals, AREAS, keptWeeks, treeStage } from '../calc/xp.js';
import { PRAYERS } from '../calc/prayers.js';
const DOWN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const daysOf = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const avg = xs => xs.length ? Math.round(sum(xs) / xs.length * 10) / 10 : null;

export function periodFacts(S, from, to, today) {
  const L = W.ledger(S), days = daysOf(from, to), known = days.filter(d => d <= today), rec = d => (d <= today ? S.days?.[d] : undefined);
  const tasks = taskStats(S, from, to, today), money = periodMoney(S, from, to, today, L);
  const doneOn = d => tasks.doneTasks.filter(t => t.doneDate === d).length;
  const perDay = days.map(d => ({ date: d, done: d <= today ? doneOn(d) : null,
    spent: d > today ? null : sum(L.spends.filter(x => x.date === d).map(x => x.a)),
    prayers: rec(d) && Array.isArray(rec(d).prayers) && (rec(d).prayers.length || rec(d).checked) ? rec(d).prayers.length : null,
    sleep: rec(d)?.sleep ?? null, steps: rec(d)?.steps ?? null, water: rec(d)?.water || null,
    xp: rec(d) ? sum(Object.values(rec(d).xp || {})) : null, checked: !!rec(d)?.checked, workout: !!rec(d)?.workout?.done }));
  const byDow = DOWN.map((day, k) => { const xs = perDay.filter(p => new Date(p.date + 'T12:00:00Z').getUTCDay() === k); return { day, k,
    done: sum(xs.map(x => x.done || 0)), n: xs.filter(x => x.done != null).length, spent: xs.filter(x => x.spent != null), days: xs.length }; });
  const spendDays = perDay.filter(p => p.spent != null && p.spent > 0);
  const byArea = Object.entries(AREAS).map(([k, name]) => ({ key: k, name, done: tasks.doneTasks.filter(t => (t.area || 'mind') === k).length, xp: 0 }));
  const inP = Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k >= from && k <= to && k <= today));
  const xpT = totals(inP); for (const a of byArea) a.xp = xpT[a.key] || 0;
  const upTo = d => Object.fromEntries(Object.entries(S.days || {}).filter(([k]) => k <= d));
  const kept = keptWeeks(upTo(to < today ? to : today)).length;
  const prayRec = perDay.filter(p => p.prayers != null);
  const perPrayer = PRAYERS.map(k => ({ name: k, n: known.filter(d => (rec(d)?.prayers || []).includes(k)).length, of: prayRec.length }));
  const habits = Object.entries(S.settings?.habits || {}).map(([k, name]) => ({ name, yes: known.filter(d => rec(d)?.habits?.[k] === 'yes').length, no: known.filter(d => rec(d)?.habits?.[k] === 'no').length, recorded: known.filter(d => rec(d)?.habits?.[k] != null).length }));
  const projects = Object.entries(S.projects || {}).map(([id, p]) => { const ts = Object.values(S.tasks || {}).filter(t => t && !t.deleted && t.project === id);
    return { id, name: p.name, status: p.status, target: p.target || null, doneIn: ts.filter(t => t.done && t.doneDate >= from && t.doneDate <= to).length, done: ts.filter(t => t.done && (!t.doneDate || t.doneDate <= to)).length, all: ts.filter(t => !t.dropped).length }; });
  const goals = Object.values(S.goals || {}).map(g => { const a = goalAt(g, addDays(from, -1)), b = goalAt(g, to < today ? to : today); return { name: g.name, target: a.target, start: a.v, end: b.v, added: sum((g.moves || []).filter(m => m.date >= from && m.date <= to && m.date <= today).map(m => m.a)), date: g.date || null, exact: b.exact }; });
  const paid = []; for (const mk of [...new Set(known.map(monthKey))]) { const det = S.months?.[mk]?.paidDetails || {}, pd = S.months?.[mk]?.paid || {};
    for (const d of debtsDue(S.settings?.debts || [], mk)) paid.push({ mk, name: d.name, amount: +d.monthly || 0, state: pd[d.id] ? (pd[d.id] === 'own' ? 'settled' : 'settled before the month') : 'not settled', on: det[d.id]?.date || null }); }
  const diffs = W.walletsOn(S) ? W.wallets(S).flatMap(w => W.walletState(S, w.id, L).diffs.filter(x => x.date >= from && x.date <= to).map(x => ({ ...x, name: w.name }))) : [];
  const top = L.spends.filter(x => x.date >= from && x.date <= to && x.date <= today).sort((a, b) => b.a - a.a).slice(0, 10).map(x => ({ date: x.date, n: x.n, cat: catOf(x)[1], wallet: x.w ? W.walletName(S, x.w) : W.UNSPECIFIED, a: x.a }));
  return {
    from, to, today, days, knownDays: known.length, partial: to > today && from <= today, future: from > today,
    tasks, perDay, byDow, byArea, projects, money, goals, paid, diffs, top,
    spendByDow: { days: spendDays.length, avg: byDow.map(x => ({ day: x.day, n: x.spent.filter(s => s.spent > 0).length, v: x.spent.length ? sum(x.spent.map(s => s.spent)) / Math.max(1, x.spent.length) : 0 })) },
    prayers: { days: prayRec.length, prayed: sum(prayRec.map(p => p.prayers)), possible: prayRec.length * 5, perPrayer },
    habits,
    sleep: { days: perDay.filter(p => p.sleep != null).length, avg: avg(perDay.filter(p => p.sleep != null).map(p => p.sleep)) },
    steps: { days: perDay.filter(p => p.steps != null).length, avg: perDay.some(p => p.steps != null) ? Math.round(avg(perDay.filter(p => p.steps != null).map(p => p.steps))) : null },
    water: { days: perDay.filter(p => p.water).length, avg: avg(perDay.filter(p => p.water).map(p => p.water)) },
    workouts: perDay.filter(p => p.workout).length, checkins: perDay.filter(p => p.checked).length,
    xp: { total: sum(byArea.map(a => a.xp)), levelFrom: levelAt(S, addDays(from, -1)).level, levelTo: levelAt(S, to < today ? to : today).level, tree: treeStage(kept), kept },
    unexplained: { count: diffs.filter(x => x.diff !== 0).length, total: sum(diffs.filter(x => x.diff !== 0).map(x => x.diff)) },
    career: { steps: Object.values(S.career || {}).filter(c => c.done && c.doneDate && c.doneDate >= from && c.doneDate <= to), done: tasks.doneTasks.filter(t => t.area === 'career'),
      open: Object.values(S.tasks || {}).filter(t => t && !t.deleted && t.area === 'career' && !t.done && !t.dropped && !t.archived), learning: S.learning || [], items: S.careerItems || [] },
  };
}

/** The difference found by one wallet count (expected, counted, difference, left for later). */
export function walletStateDiff(S, w, checkId, L = W.ledger(S)) { return W.walletState(S, w, L).diffs.find(d => d.check.id === checkId) || null; }
