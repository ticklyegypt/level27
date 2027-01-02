// Wallets: where your money is (InstaPay / bank, cash with you, cash at home, and any you add).
//
// Rules, as you set them on Jan 2, 2027:
// - Every entry has its own id and a time (at, milliseconds). An entry is saved on the Cairo day of its time.
// - A spend comes off only its own wallet; money in goes only into its own wallet.
// - A transfer takes from one wallet and adds to another. It is never spending or income, and the total never changes.
// - A balance check is what you counted. From a check on, a wallet's balance is that count plus what happened after it.
//   So explaining a difference later (with entries timed just before the check) can never take the money off twice.
// - A difference is never guessed. It stays pending until you say what it was: spending, money in, a transfer,
//   "not sorted yet" spending, a correction, or a fix to the count itself.
// - Old entries without a wallet stay as they are and count as "Not specified". They never join a wallet's balance.
// Everything here is plain arithmetic on your records, in whole piastres, so the same records always give the same result.
import { cairoNow, monthKey, addDays } from '../core/time.js';

export const DEFAULT_WALLETS = [
  { id: 'instapay', name: 'InstaPay / Bank', kind: 'bank' },
  { id: 'cash-me', name: 'Cash with me', kind: 'cash' },
  { id: 'cash-home', name: 'Cash at home', kind: 'cash' },
];
export const UNSPECIFIED = 'Not specified';
export const UNSORTED = 'unsorted'; // the category for spending you haven't sorted yet
export const INCOME_KINDS = [['salary', 'Salary'], ['income', 'Extra income'], ['gift', 'Gift'], ['refund', 'Refund'], ['other', 'Other']];

const P = x => Math.round((+x || 0) * 100);          // to piastres
const E = p => p / 100;                               // back to pounds
export const dayOf = at => cairoNow(new Date(at)).date;
export const atOf = x => +(x.at ?? x.t ?? 0);
export const wallets = S => (S.settings?.wallets || []);
export const activeWallets = S => wallets(S).filter(w => !w.archived);
export const walletName = (S, id) => wallets(S).find(w => w.id === id)?.name || UNSPECIFIED;
export const walletsOn = S => wallets(S).length > 0;

/** Every dated list in one pass: spends, money in, transfers, corrections and checks, each with its day. */
export function ledger(S) {
  const out = { spends: [], incomes: [], moves: [], fixes: [], checks: [], payments: [] };
  for (const [date, d] of Object.entries(S.days || {})) {
    for (const k of ['spends', 'incomes', 'moves', 'fixes', 'checks']) for (const x of d?.[k] || []) out[k].push({ ...x, date: d.date || date, at: atOf(x) });
  }
  for (const [mk, m] of Object.entries(S.months || {})) for (const [id, how] of Object.entries(m?.paid || {})) {
    const det = m.paidDetails?.[id]; if (how !== 'own' || !det) continue;
    out.payments.push({ id: `${mk}:${id}`, debt: id, a: +det.a || 0, w: det.w || null, at: +(det.at ?? det.t ?? 0), date: det.date || mk + '-01', mk });
  }
  return out;
}

/** The money movements of one wallet, each with its signed amount in piastres. */
export function movements(L, w) {
  const xs = [];
  for (const x of L.spends) if (x.w === w) xs.push({ kind: 'spend', at: x.at, p: -P(x.a), x });
  for (const x of L.incomes) if (x.w === w) xs.push({ kind: 'income', at: x.at, p: P(x.a), x });
  for (const x of L.moves) { if (x.from === w) xs.push({ kind: 'out', at: x.at, p: -P(x.a), x }); if (x.to === w) xs.push({ kind: 'in', at: x.at, p: P(x.a), x }); }
  for (const x of L.fixes) if (x.w === w) xs.push({ kind: 'fix', at: x.at, p: P(x.a), x });
  for (const x of L.payments) if (x.w === w) xs.push({ kind: 'payment', at: x.at, p: -P(x.a), x });
  return xs.sort((a, b) => a.at - b.at);
}

/** One wallet, worked out from its opening balance and its checks. `until` stops the count at a moment (for history). */
export function walletState(S, w, L = ledger(S), until = Infinity) {
  const def = wallets(S).find(x => x.id === w) || { id: w, name: UNSPECIFIED, opening: 0, since: 0 };
  const since = +def.since || 0, moves = movements(L, w).filter(m => m.at >= since && m.at <= until);
  const checks = L.checks.filter(c => c.w === w && c.at >= since && c.at <= until).sort((a, b) => a.at - b.at);
  // The first stretch starts at the opening moment itself; later ones start just after the previous check.
  let base = P(def.opening), from = since, first = true;
  const inStretch = m => (first ? m.at >= from : m.at > from);
  const diffs = [];
  for (const c of checks) {
    const expected = base + moves.filter(m => inStretch(m) && m.at <= c.at).reduce((s, m) => s + m.p, 0);
    const actual = P(c.v), d = actual - expected;
    diffs.push({ check: c, w, expected: E(expected), actual: E(actual), diff: E(d), later: !!c.later, date: c.date, at: c.at });
    base = actual; from = c.at; first = false;
  }
  const current = base + moves.filter(inStretch).reduce((s, m) => s + m.p, 0);
  const tot = k => E(moves.filter(m => m.kind === k).reduce((s, m) => s + Math.abs(m.p), 0));
  const last = checks[checks.length - 1] || null;
  return {
    id: w, name: def.name, kind: def.kind || 'cash', archived: !!def.archived,
    opening: E(P(def.opening)), current: E(current), lastCheck: last ? { v: last.v, at: last.at, date: last.date, id: last.id } : null,
    income: tot('income'), expenses: tot('spend'), transfersIn: tot('in'), transfersOut: tot('out'), payments: tot('payment'), fixes: E(moves.filter(m => m.kind === 'fix').reduce((s, m) => s + m.p, 0)),
    // What the entries alone say, as if no count had ever been made. The gap to `current` is the unexplained part.
    ledger: E(P(def.opening) + moves.reduce((s, m) => s + m.p, 0)),
    diffs, pending: E(diffs.filter(x => x.diff !== 0).reduce((s, x) => s + P(x.diff), 0)),
  };
}

/** All wallets together. Archived wallets keep their history but leave the totals once they are empty. */
export function walletsSummary(S, L = ledger(S)) {
  const list = wallets(S).map(w => walletState(S, w.id, L));
  const counted = list.filter(w => !w.archived || w.current !== 0);
  const total = E(counted.reduce((s, w) => s + P(w.current), 0));
  const pend = counted.flatMap(w => w.diffs.filter(d => d.diff !== 0));
  return {
    list, total,
    cash: E(counted.filter(w => w.kind === 'cash').reduce((s, w) => s + P(w.current), 0)),
    digital: E(counted.filter(w => w.kind !== 'cash').reduce((s, w) => s + P(w.current), 0)),
    pending: pend, missing: E(pend.filter(d => d.diff < 0).reduce((s, d) => s - P(d.diff), 0)), extra: E(pend.filter(d => d.diff > 0).reduce((s, d) => s + P(d.diff), 0)),
  };
}

/** Savings goals whose money you keep in one of these wallets. Only those are set aside from spendable money;
 *  a goal kept somewhere else (or not said) is never taken out of your wallets. */
export function reserved(S) {
  const ids = new Set(wallets(S).map(w => w.id));
  return E(Object.values(S.goals || {}).filter(g => g?.w && ids.has(g.w)).reduce((s, g) => s + P((+g.opening || 0) + (g.moves || []).reduce((a, m) => a + (+m.a || 0), 0)), 0));
}
/** The day's figures for Today and Money: income, spending and transfers on a Cairo day. Transfers never count as either. */
export function dayFigures(S, date, L = ledger(S)) {
  const on = x => x.date === date;
  const spends = L.spends.filter(on), incomes = L.incomes.filter(on), moves = L.moves.filter(on);
  const sumA = xs => E(xs.reduce((s, x) => s + P(x.a), 0));
  return { spent: sumA(spends), unsorted: sumA(spends.filter(x => x.c === UNSORTED)), income: sumA(incomes), moved: sumA(moves), spends, incomes, moves };
}

// ---------- changes. Each takes the app state and changes it in place; each id is made once, when a form opens,
// so a double tap, a resend or a second device can't add the same entry twice.
const dayRec = (S, date) => (S.days[date] ||= { date, xp: {}, prayers: [], spends: [], habits: {}, water: 0 });
const has = (S, k, id) => Object.values(S.days || {}).some(d => (d[k] || []).some(x => x.id === id));
function push(S, k, entry) { if (has(S, k, entry.id)) return false; const d = dayRec(S, dayOf(entry.at)); (d[k] ||= []).push(entry); return true; }
const money = a => { const v = Math.round(+a * 100) / 100; if (!(v > 0) || !Number.isFinite(v)) throw new Error('Type an amount above 0.'); return v; };
const known = (S, w) => { if (!wallets(S).some(x => x.id === w)) throw new Error('Pick a wallet.'); return w; };

/** Set up wallets with the balances you counted. Nothing is made up: each opening is what you typed, at that moment. */
export function setupWallets(S, openings, at) {
  S.settings.wallets ||= [];
  for (const [i, w] of DEFAULT_WALLETS.entries()) if (!S.settings.wallets.some(x => x.id === w.id)) {
    const v = openings[w.id]; if (v == null || v === '') continue;
    const o = Math.round(+v * 100) / 100; if (!(o >= 0)) throw new Error('An opening balance can\u2019t be below 0.');
    S.settings.wallets.push({ ...w, opening: o, since: at, sinceDate: dayOf(at), archived: false, order: i });
  }
  return S.settings.wallets;
}
export function addWallet(S, { id, name, kind = 'cash', opening = 0 }, at) {
  name = String(name || '').trim(); if (!name) throw new Error('Name the wallet.');
  S.settings.wallets ||= []; if (S.settings.wallets.some(x => x.id === id)) return false;
  const o = Math.round(+opening * 100) / 100; if (!(o >= 0)) throw new Error('An opening balance can\u2019t be below 0.');
  S.settings.wallets.push({ id, name: name.slice(0, 40), kind, opening: o, since: at, sinceDate: dayOf(at), archived: false, order: S.settings.wallets.length }); return true;
}
export function renameWallet(S, id, name) { const w = wallets(S).find(x => x.id === id); name = String(name || '').trim(); if (!w || !name) return false; w.name = name.slice(0, 40); return true; }
/** Archive hides a wallet from entry forms. Its history stays. A wallet with money in it can't be archived. */
export function archiveWallet(S, id, on = true) { const w = wallets(S).find(x => x.id === id); if (!w) return false; if (on && walletState(S, id).current !== 0) throw new Error('Move or spend what\u2019s in it first, so no money disappears from your total.'); w.archived = on; return true; }

export function addSpend(S, { id, a, n, c = 'other', w, at, note }) { return push(S, 'spends', { id, a: money(a), n: String(n || '').trim().slice(0, 60) || 'Spending', c, w: known(S, w), at, t: at, ...(note ? { note: String(note).slice(0, 200) } : {}) }); }
export function addIncome(S, { id, a, n, kind = 'income', w, at, note }) { return push(S, 'incomes', { id, a: money(a), n: String(n || '').trim().slice(0, 60) || 'Money in', kind, w: known(S, w), at, t: at, ...(note ? { note: String(note).slice(0, 200) } : {}) }); }
export function addTransfer(S, { id, from, to, a, at, note }) {
  known(S, from); known(S, to); if (from === to) throw new Error('Pick two different wallets.');
  return push(S, 'moves', { id, from, to, a: money(a), at, ...(note ? { note: String(note).slice(0, 200) } : {}) });
}
/** What you counted in a wallet. The difference from the expected balance is worked out, never assumed. */
export function addCheck(S, { id, w, v, at, when = 'any' }) {
  known(S, w); const val = Math.round(+v * 100) / 100; if (!(val >= 0) || !Number.isFinite(val)) throw new Error('Type what the wallet holds, 0 or more.');
  return push(S, 'checks', { id, w, v: val, at, when });
}

const findIn = (S, k, id) => { for (const d of Object.values(S.days || {})) { const i = (d[k] || []).findIndex(x => x.id === id); if (i >= 0) return { d, i, x: d[k][i] }; } return null; };
/** Change an entry. It keeps its id, so a change can never add it twice; moving it to another day moves the record. */
export function editEntry(S, k, id, patch) {
  const f = findIn(S, k, id); if (!f) return false;
  const nx = { ...f.x, ...patch }; if ('a' in patch) nx.a = money(patch.a); if (nx.w) known(S, nx.w); if (k === 'moves' && nx.from === nx.to) throw new Error('Pick two different wallets.');
  if ('at' in patch) nx.t = k === 'moves' || k === 'checks' ? nx.t : patch.at;
  f.d[k].splice(f.i, 1); const d = dayRec(S, dayOf(atOf(nx))); (d[k] ||= []).push(nx); return true;
}
/** Remove an entry and get it back for Undo. */
export function removeEntry(S, k, id) { const f = findIn(S, k, id); if (!f) return null; f.d[k].splice(f.i, 1); return f.x; }
export function restoreEntry(S, k, x) { return push(S, k, x); }

// ---------- explaining a difference. Every explanation is timed just before the check it explains, so it adds to what
// was expected at that check and closes the gap, and the balance after the check stays what you counted.
export function diffOf(S, checkId) {
  const c = ledger(S).checks.find(x => x.id === checkId); if (!c) return null;
  return walletState(S, c.w).diffs.find(d => d.check.id === checkId) || null;
}
const before = c => c.at - 1;
function room(S, checkId, sign) {
  const d = diffOf(S, checkId); if (!d) throw new Error('That balance check is gone.');
  if (Math.sign(d.diff) !== sign) throw new Error(sign < 0 ? 'Nothing is missing from this wallet.' : 'This wallet has no extra money to explain.');
  return d;
}
/** Money that went: one or more spends. Their total can be less than the gap (the rest stays pending) but never more. */
export function explainAsSpends(S, checkId, parts) {
  const d = room(S, checkId, -1), gap = -P(d.diff), total = parts.reduce((s, p) => s + P(money(p.a)), 0);
  if (total > gap) throw new Error(`That\u2019s more than the ${E(gap)} EGP difference.`);
  return parts.map(p => push(S, 'spends', { id: p.id, a: money(p.a), n: String(p.n || '').trim().slice(0, 60) || 'Spending', c: p.c || 'other', w: d.w, at: before(d.check), t: before(d.check), for: checkId }));
}
/** Spending you can't place yet. It counts as spending, under "Not sorted yet", so your totals stay true. */
export function explainAsUnsorted(S, checkId, id, a) {
  const d = room(S, checkId, -1), gap = -P(d.diff), v = a == null ? E(gap) : money(a);
  if (P(v) > gap) throw new Error(`That\u2019s more than the ${E(gap)} EGP difference.`);
  return push(S, 'spends', { id, a: v, n: 'Not sorted yet', c: UNSORTED, w: d.w, at: before(d.check), t: before(d.check), for: checkId });
}
export function explainAsIncome(S, checkId, parts) {
  const d = room(S, checkId, 1), gap = P(d.diff), total = parts.reduce((s, p) => s + P(money(p.a)), 0);
  if (total > gap) throw new Error(`That\u2019s more than the ${E(gap)} EGP difference.`);
  return parts.map(p => push(S, 'incomes', { id: p.id, a: money(p.a), n: String(p.n || '').trim().slice(0, 60) || 'Money in', kind: p.kind || 'income', w: d.w, at: before(d.check), t: before(d.check), for: checkId }));
}
/** A transfer you didn't log. Missing money went to the other wallet; extra money came from it. */
export function explainAsTransfer(S, checkId, { id, other, a }) {
  const d0 = diffOf(S, checkId); if (!d0 || d0.diff === 0) throw new Error('There\u2019s no difference to explain.');
  const d = room(S, checkId, Math.sign(d0.diff)), v = money(a ?? Math.abs(d.diff));
  if (P(v) > Math.abs(P(d.diff))) throw new Error(`That\u2019s more than the ${Math.abs(d.diff)} EGP difference.`);
  known(S, other); if (other === d.w) throw new Error('Pick the other wallet.');
  return push(S, 'moves', d.diff < 0 ? { id, from: d.w, to: other, a: v, at: before(d.check), for: checkId } : { id, from: other, to: d.w, a: v, at: before(d.check), for: checkId });
}
/** A correction: the earlier figure was wrong (an opening balance, say). It is neither spending nor income. */
export function explainAsCorrection(S, checkId, { id, why }) {
  const d = diffOf(S, checkId); if (!d || d.diff === 0) throw new Error('There\u2019s no difference to correct.');
  return push(S, 'fixes', { id, w: d.w, a: d.diff, at: before(d.check), why: String(why || 'Balance correction').slice(0, 120), for: checkId });
}
/** The count itself was typed wrong. The old figure is kept beside the new one. */
export function fixCount(S, checkId, v, now) {
  const f = findIn(S, 'checks', checkId); if (!f) return false; const val = Math.round(+v * 100) / 100;
  if (!(val >= 0) || !Number.isFinite(val)) throw new Error('Type what the wallet holds, 0 or more.');
  f.x.was = [...(f.x.was || []), { v: f.x.v, at: now }]; f.x.v = val; return true;
}
/** Keep it pending, marked "I'll sort it later". It changes nothing else. */
export function leaveForLater(S, checkId, on = true) { const f = findIn(S, 'checks', checkId); if (!f) return false; f.x.later = on; return true; }
/** Split "not sorted yet" spending into real spends. The wallet's balance and the check don't move: only the labels do. */
export function splitUnsorted(S, spendId, parts) {
  const f = findIn(S, 'spends', spendId); if (!f || f.x.c !== UNSORTED) throw new Error('That entry is not unsorted spending.');
  const total = parts.reduce((s, p) => s + P(money(p.a)), 0); if (total > P(f.x.a)) throw new Error(`That\u2019s more than the ${f.x.a} EGP to sort.`);
  const left = P(f.x.a) - total, base = f.x;
  if (left) f.x.a = E(left); else f.d.spends.splice(f.i, 1);
  return parts.map(p => push(S, 'spends', { id: p.id, a: money(p.a), n: String(p.n || '').trim().slice(0, 60) || 'Spending', c: p.c || 'other', w: base.w, at: base.at, t: base.t, for: base.for, from: spendId }));
}

// ---------- the reconciliation center
export function reconciliation(S, L = ledger(S)) {
  const ws = wallets(S).map(w => walletState(S, w.id, L));
  const all = ws.flatMap(w => w.diffs.map(d => ({ ...d, name: w.name })));
  const explained = all.filter(d => d.diff === 0 && L.spends.concat(L.incomes, L.moves, L.fixes).some(x => x.for === d.check.id));
  const unsorted = L.spends.filter(x => x.c === UNSORTED);
  return {
    missing: all.filter(d => d.diff < 0), extra: all.filter(d => d.diff > 0), explained, unsorted,
    unsortedTotal: E(unsorted.reduce((s, x) => s + P(x.a), 0)),
    corrections: L.fixes, correctionsTotal: E(L.fixes.reduce((s, x) => s + P(x.a), 0)),
    pendingTotal: E(all.filter(d => d.diff !== 0).reduce((s, d) => s + Math.abs(P(d.diff)), 0)),
  };
}

// ---------- analytics. Transfers and corrections are never spending or income, so they never change these figures.
const inRange = (from, to) => x => x.date >= from && x.date <= to;
export function spendingBy(S, from, to, L = ledger(S)) {
  const xs = L.spends.filter(inRange(from, to)), byW = new Map(), byC = new Map();
  for (const x of xs) { const w = x.w || ''; byW.set(w, (byW.get(w) || 0) + P(x.a)); byC.set(x.c || 'other', (byC.get(x.c || 'other') || 0) + P(x.a)); }
  const kindOf = id => wallets(S).find(w => w.id === id)?.kind;
  const sumK = k => E([...byW].filter(([id]) => (kindOf(id) || '') === k).reduce((s, [, p]) => s + p, 0));
  return {
    total: E(xs.reduce((s, x) => s + P(x.a), 0)),
    confirmed: E(xs.filter(x => x.c !== UNSORTED).reduce((s, x) => s + P(x.a), 0)), unsorted: E(xs.filter(x => x.c === UNSORTED).reduce((s, x) => s + P(x.a), 0)),
    byWallet: [...byW].map(([id, p]) => ({ id: id || null, name: id ? walletName(S, id) : UNSPECIFIED, v: E(p) })).sort((a, b) => b.v - a.v),
    byCategory: [...byC].map(([c, p]) => ({ c, v: E(p) })).sort((a, b) => b.v - a.v),
    cash: sumK('cash'), digital: sumK('bank'), unspecified: E(byW.get('') || 0),
  };
}
export function incomeBy(S, from, to, L = ledger(S)) { const xs = L.incomes.filter(inRange(from, to)); return { total: E(xs.reduce((s, x) => s + P(x.a), 0)), list: xs.sort((a, b) => a.at - b.at) }; }
export function transfersBy(S, from, to, L = ledger(S)) { const xs = L.moves.filter(inRange(from, to)); return { total: E(xs.reduce((s, x) => s + P(x.a), 0)), list: xs.sort((a, b) => a.at - b.at) }; }
/** The moment a Cairo day ends (the next midnight), in summer time (UTC+3) or winter time (UTC+2). */
export function endOfDay(d) { const nx = addDays(d, 1), t3 = Date.parse(nx + 'T00:00:00+03:00'); return dayOf(t3) === nx ? t3 : t3 + 3600e3; }
/** Each wallet's balance at the end of each Cairo day in a range: the history chart. */
export function balanceHistory(S, from, to, L = ledger(S)) {
  const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return activeWallets(S).map(w => ({ id: w.id, name: w.name, pts: days.map(d => ({ date: d, v: walletState(S, w.id, L, endOfDay(d) - 1).current })) }));
}
export function spendingSeries(S, from, to, L = ledger(S)) {
  const m = new Map(); for (const x of L.spends.filter(inRange(from, to))) m.set(x.date, (m.get(x.date) || 0) + P(x.a));
  const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, v: E(m.get(d) || 0) }); return out;
}
export const monthOf = x => monthKey(x.date);

// ---------- answers for the assistant (built-in, nothing leaves the device)
export function walletFacts(S, T, L = ledger(S)) {
  const sm = walletsSummary(S, L), mk = monthKey(T), month = spendingBy(S, mk + '-01', mk + '-31', L), day = dayFigures(S, T, L), rec = reconciliation(S, L);
  const usedMost = month.byWallet.filter(x => x.id)[0] || null;
  return { total: sm.total, wallets: sm.list.filter(w => !w.archived).map(w => ({ name: w.name, v: w.current, kind: w.kind })), cash: sm.cash, digital: sm.digital,
    today: day, unsorted: rec.unsortedTotal, pending: rec.pendingTotal, month, usedMost };
}

/** A Cairo wall-clock time (YYYY-MM-DD and HH:MM) as a moment, in summer or winter time. */
export function cairoAt(date, hm) {
  const [h, m] = String(hm || '12:00').split(':').map(Number), want = h * 60 + m;
  for (const off of ['+02:00', '+03:00']) { const t = Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00${off}`), c = cairoNow(new Date(t)); if (c.date === date && c.mins === want) return t; }
  return Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+02:00`);
}
/** Transfers you make most, for the shortcuts. Your usual four until you have a history. */
export function transferShortcuts(S, L = ledger(S)) {
  const ok = id => activeWallets(S).some(w => w.id === id), m = new Map();
  for (const x of L.moves) if (!x.for && ok(x.from) && ok(x.to)) { const k = x.from + '>' + x.to; m.set(k, (m.get(k) || 0) + 1); }
  const base = [['cash-home', 'cash-me'], ['cash-me', 'cash-home'], ['instapay', 'cash-me'], ['cash-me', 'instapay']].filter(([a, b]) => ok(a) && ok(b)).map(p => p.join('>'));
  return [...new Set([...[...m].sort((a, b) => b[1] - a[1]).map(x => x[0]), ...base])].slice(0, 4).map(k => k.split('>'));
}
