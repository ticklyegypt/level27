// Wallets and reconciliation: every test asked for on Jan 2, 2027 (section 14), on made-up records.
// Each check prints what was expected and what came out; the table is written to test/fixtures/wallets-results.txt.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as W from '../../js/calc/wallets.js';
import { monthMoney, incomeOf, incomeMonthFor, addMove, goalBalance, savingsTotal } from '../../js/calc/money.js';
import { planStatement } from '../../js/import/bank.js';
import { merge } from '../../js/sync/engine.js';
import { fromRecords, toRecords } from '../../js/core/records.js';

const rows = [];
function is(group, what, expected, actual) { rows.push({ group, what, expected, actual, ok: JSON.stringify(expected) === JSON.stringify(actual) }); assert.deepEqual(actual, expected, `${group}: ${what}`); }
after(() => {
  const w = Math.max(...rows.map(r => r.what.length));
  const out = [`Wallets and reconciliation tests, ${rows.length} checks, ${rows.filter(r => r.ok).length} as expected. Made-up records, Cairo time.`, ''];
  let g = ''; for (const r of rows) { if (r.group !== g) { out.push('', r.group); g = r.group; } out.push(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.what.padEnd(w)}  expected ${JSON.stringify(r.expected)}  actual ${JSON.stringify(r.actual)}`); }
  writeFileSync(new URL('../fixtures/wallets-results.txt', import.meta.url), out.join('\n') + '\n');
});
const at = s => Date.parse(s + (s.length === 16 ? ':00' : '') + '+02:00'); // Cairo winter time
let n = 0; const id = p => `${p}-${++n}`;
const blank = () => fromRecords([]);
function started(o = { instapay: 1250, 'cash-home': 2000, 'cash-me': 0 }, when = '2027-01-03T07:00') { const S = blank(); W.setupWallets(S, o, at(when)); return S; }
const bal = S => Object.fromEntries(W.walletsSummary(S).list.map(w => [w.id, w.current]));
const total = S => W.walletsSummary(S).total;
const spent = (S, f = '2027-01-01', t = '2027-12-31') => W.spendingBy(S, f, t).total;

// The same steps as your Jan 2 example, with made-up amounts (your own figures run from the project folder, not from here).
test('1. Your example, same steps: an Uber, cash to carry, a short count, then explained', () => {
  const S = started(), G = '1. Your example, with made-up amounts';
  is(G, 'total at the start', 3250, total(S));
  W.addSpend(S, { id: id('s'), a: 75, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:10') });
  W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 300, at: at('2027-01-03T08:30') });
  is(G, 'InstaPay after Uber', 1175, bal(S).instapay);
  is(G, 'cash at home after the transfer', 1700, bal(S)['cash-home']);
  is(G, 'expected cash with me', 300, bal(S)['cash-me']);
  const chk = id('c'); W.addCheck(S, { id: chk, w: 'cash-me', v: 240, at: at('2027-01-03T20:00'), when: 'evening' });
  const d = W.diffOf(S, chk);
  is(G, 'actual cash with me', 240, d.actual);
  is(G, 'unexplained cash spending', -60, d.diff);
  is(G, 'actual combined remaining', 3115, total(S));
  is(G, 'spending before explaining', 75, spent(S));
  is(G, 'transfers never count as spending', 75, W.dayFigures(S, '2027-01-03').spent);
  W.explainAsSpends(S, chk, [{ id: id('p'), a: 35, n: 'Coffee and chips', c: 'food' }, { id: id('p'), a: 25, n: 'Breakfast', c: 'food' }]);
  is(G, 'total spending after explaining', 135, spent(S));
  is(G, 'total transfers', 300, W.transfersBy(S, '2027-01-01', '2027-12-31').total);
  is(G, 'remaining money after explaining', 3115, total(S));
  is(G, 'cash with me is still 240, not 180', 240, bal(S)['cash-me']);
  is(G, 'pending reconciliation', 0, W.reconciliation(S).pendingTotal);
  is(G, 'the two parts are on Jan 3, before the check', ['2027-01-03', '2027-01-03'], S.days['2027-01-03'].spends.filter(x => x.for === chk).map(x => x.date || '2027-01-03'));
});

test('2. Several spends from different wallets each come off their own wallet', () => {
  const S = started(), G = '2. Spends from different wallets';
  W.addSpend(S, { id: id('s'), a: 60, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:00') });
  W.addSpend(S, { id: id('s'), a: 35.5, n: 'Lunch', c: 'food', w: 'cash-home', at: at('2027-01-03T13:00') });
  W.addSpend(S, { id: id('s'), a: 120, n: 'Shirt', c: 'shopping', w: 'instapay', at: at('2027-01-03T17:00') });
  is(G, 'balances', { instapay: 1070, 'cash-me': 0, 'cash-home': 1964.5 }, bal(S));
  is(G, 'spending by wallet', [{ id: 'instapay', v: 180 }, { id: 'cash-home', v: 35.5 }], W.spendingBy(S, '2027-01-03', '2027-01-03').byWallet.map(x => ({ id: x.id, v: x.v })));
  is(G, 'cash and digital', { cash: 35.5, digital: 180 }, (x => ({ cash: x.cash, digital: x.digital }))(W.spendingBy(S, '2027-01-03', '2027-01-03')));
  is(G, 'total', 3250 - 215.5, total(S));
});

test('3. Transfers in and out move money and change nothing else', () => {
  const S = started(), G = '3. Transfers';
  const t0 = total(S);
  W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 300, at: at('2027-01-03T08:00') });
  W.addTransfer(S, { id: id('m'), from: 'cash-me', to: 'cash-home', a: 100, at: at('2027-01-03T22:00') });
  W.addTransfer(S, { id: id('m'), from: 'instapay', to: 'cash-me', a: 200, at: at('2027-01-04T09:00') });
  W.addTransfer(S, { id: id('m'), from: 'cash-me', to: 'instapay', a: 50, at: at('2027-01-04T18:00') });
  is(G, 'balances', { instapay: 1100, 'cash-me': 350, 'cash-home': 1800 }, bal(S));
  is(G, 'combined money unchanged', t0, total(S));
  is(G, 'spending unchanged', 0, spent(S));
  is(G, 'income unchanged', 0, W.incomeBy(S, '2027-01-01', '2027-12-31').total);
  is(G, 'cash with me: in and out', { in: 500, out: 150 }, (w => ({ in: w.transfersIn, out: w.transfersOut }))(W.walletState(S, 'cash-me')));
  is(G, 'same wallet both sides is refused', 'Pick two different wallets.', (() => { try { W.addTransfer(S, { id: id('m'), from: 'cash-me', to: 'cash-me', a: 1, at: at('2027-01-04T19:00') }); } catch (e) { return e.message; } })());
  is(G, 'a month\u2019s money is untouched', monthMoney(started(), '2027-01').expected, monthMoney(S, '2027-01').expected);
});

test('4 to 6. Unknown spending, explaining it later, and explaining part of it', () => {
  const S = started(), G = '4-6. Unknown spending and partial explanations';
  W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 500, at: at('2027-01-03T08:00') });
  const chk = id('c'); W.addCheck(S, { id: chk, w: 'cash-me', v: 410, at: at('2027-01-03T21:00') });
  is(G, 'difference found, nothing assumed', -90, W.diffOf(S, chk).diff);
  is(G, 'spending stays as logged', 0, spent(S));
  is(G, 'reconciliation center: missing', [{ w: 'cash-me', diff: -90 }], W.reconciliation(S).missing.map(d => ({ w: d.w, diff: d.diff })));
  W.explainAsSpends(S, chk, [{ id: id('p'), a: 25, n: 'Taxi', c: 'transport' }]);
  is(G, 'after explaining 25: still pending', -65, W.diffOf(S, chk).diff);
  is(G, 'spending counted once', 25, spent(S));
  is(G, 'more than the gap is refused', 'That\u2019s more than the 65 EGP difference.', (() => { try { W.explainAsSpends(S, chk, [{ id: id('p'), a: 70 }]); } catch (e) { return e.message; } })());
  W.leaveForLater(S, chk);
  is(G, 'left for later: still pending', -65, W.diffOf(S, chk).diff);
  const u = id('u'); W.explainAsUnsorted(S, chk, u);
  is(G, 'rest as not sorted yet: nothing pending', 0, W.reconciliation(S).pendingTotal);
  is(G, 'unsorted spending total', 65, W.reconciliation(S).unsortedTotal);
  is(G, 'confirmed and unsorted spending', { confirmed: 25, unsorted: 65 }, (x => ({ confirmed: x.confirmed, unsorted: x.unsorted }))(W.spendingBy(S, '2027-01-01', '2027-12-31')));
  const before = bal(S);
  W.splitUnsorted(S, u, [{ id: id('p'), a: 40, n: 'Groceries', c: 'food' }]);
  is(G, 'sorting 40 of it later changes no balance', before, bal(S));
  is(G, 'unsorted left', 25, W.reconciliation(S).unsortedTotal);
  is(G, 'total spending still 90', 90, spent(S));
  is(G, 'cash with me is what you counted', 410, bal(S)['cash-me']);
});

test('7. Fixing a mistyped count, and a correction for a wrong opening balance', () => {
  const S = started(), G = '7. Corrections';
  const c1 = id('c'); W.addCheck(S, { id: c1, w: 'instapay', v: 12500, at: at('2027-01-03T09:00') }); // a zero too many
  is(G, 'mistyped count shows a difference', 11250, W.diffOf(S, c1).diff);
  W.fixCount(S, c1, 1250, at('2027-01-03T09:05'));
  is(G, 'after fixing the count', 0, W.diffOf(S, c1).diff);
  is(G, 'the old figure is kept', [12500], S.days['2027-01-03'].checks.find(x => x.id === c1).was.map(x => x.v));
  const c2 = id('c'); W.addCheck(S, { id: c2, w: 'cash-home', v: 2150, at: at('2027-01-03T10:00') });
  W.explainAsCorrection(S, c2, { id: id('f'), why: 'Opening balance was counted wrong' });
  is(G, 'correction closes it', 0, W.diffOf(S, c2).diff);
  is(G, 'a correction is not income', 0, W.incomeBy(S, '2027-01-01', '2027-12-31').total);
  is(G, 'nor spending', 0, spent(S));
  is(G, 'balance is what you counted', 2150, bal(S)['cash-home']);
  is(G, 'corrections listed', 150, W.reconciliation(S).correctionsTotal);
});

test('8. Refunds and other money in', () => {
  const S = started(), G = '8. Refunds';
  W.addSpend(S, { id: id('s'), a: 300, n: 'Headphones', c: 'shopping', w: 'instapay', at: at('2027-01-05T12:00') });
  W.addIncome(S, { id: id('i'), a: 300, n: 'Headphones refund', kind: 'refund', w: 'instapay', at: at('2027-01-07T12:00') });
  is(G, 'InstaPay back where it was', 1250, bal(S).instapay);
  is(G, 'spending keeps the purchase', 300, spent(S));
  is(G, 'the refund is money in', 300, W.incomeBy(S, '2027-01-01', '2027-12-31').total);
  is(G, 'this month\u2019s money counts it as other money in, as before', 300, monthMoney(S, '2027-01').extra);
});

test('9. A missing transfer explains two differences at once', () => {
  const S = started(), G = '9. Missing transfer';
  W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 500, at: at('2027-01-03T08:00') });
  // In the evening 200 went back into the drawer at home without being logged.
  const cm = id('c'), ch = id('c');
  W.addCheck(S, { id: cm, w: 'cash-me', v: 300, at: at('2027-01-03T21:00') });
  is(G, 'cash with me is 200 short', -200, W.diffOf(S, cm).diff);
  W.explainAsTransfer(S, cm, { id: id('m'), other: 'cash-home' });
  is(G, 'explained', 0, W.diffOf(S, cm).diff);
  W.addCheck(S, { id: ch, w: 'cash-home', v: 1700, at: at('2027-01-03T21:05') });
  is(G, 'cash at home then counts right', 0, W.diffOf(S, ch).diff);
  is(G, 'total unchanged', 3250, total(S));
  is(G, 'no spending', 0, spent(S));
});

test('10. Importing the same statement twice adds nothing the second time', () => {
  const S = started(), G = '10. Repeated imports';
  const rowsIn = [{ date: '2027-01-04', desc: 'CARREFOUR', a: 450, dir: 'out' }, { date: '2027-01-05', desc: 'VODAFONE', a: 200, dir: 'out' }];
  const first = planStatement(S, rowsIn);
  is(G, 'first import: both new and ticked', [['new', true], ['new', true]], first.map(r => [r.kind, r.pick]));
  for (const r of first) W.addSpend(S, { id: id('s'), a: r.a, n: r.desc, c: r.c, w: 'instapay', at: at(r.date + 'T12:00') }) && (S.days[r.date].spends.at(-1).src = r.key);
  const again = planStatement(S, rowsIn);
  is(G, 'second import: already imported, not ticked', [['imported', false], ['imported', false]], again.map(r => [r.kind, r.pick]));
  is(G, 'InstaPay counted once', 1250 - 650, bal(S).instapay);
});

test('11. Changing older entries', () => {
  const S = started(), G = '11. Editing history';
  const s1 = id('s'); W.addSpend(S, { id: s1, a: 50, n: 'Snack', c: 'food', w: 'cash-home', at: at('2027-01-03T10:00') });
  const chk = id('c'); W.addCheck(S, { id: chk, w: 'cash-home', v: 1950, at: at('2027-01-03T20:00') });
  is(G, 'balanced at the check', 0, W.diffOf(S, chk).diff);
  W.editEntry(S, 'spends', s1, { a: 70 });
  is(G, 'raising a spend before a check shows a difference there', 20, W.diffOf(S, chk).diff);
  is(G, 'and the balance stays what you counted', 1950, bal(S)['cash-home']);
  const s2 = id('s'); W.addSpend(S, { id: s2, a: 30, n: 'Bread', c: 'food', w: 'cash-home', at: at('2027-01-04T09:00') });
  W.editEntry(S, 'spends', s2, { a: 35, at: at('2027-01-05T09:00') });
  is(G, 'a spend after the check changes the balance', 1915, bal(S)['cash-home']);
  is(G, 'moving it to another day keeps one copy', [undefined, 1], [S.days['2027-01-04'].spends.find(x => x.id === s2), S.days['2027-01-05'].spends.filter(x => x.id === s2).length]);
  is(G, 'changing the wallet of a spend', { 'cash-home': 1950, instapay: 1215 }, (W.editEntry(S, 'spends', s2, { w: 'instapay' }), { 'cash-home': bal(S)['cash-home'], instapay: bal(S).instapay }));
});

test('12. Undo, and putting things back', () => {
  const S = started(), G = '12. Undo and rollback';
  const before = JSON.stringify(toRecordsObj(S));
  const s1 = id('s'), m1 = id('m');
  W.addSpend(S, { id: s1, a: 60, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:00') });
  W.addTransfer(S, { id: m1, from: 'cash-home', to: 'cash-me', a: 200, at: at('2027-01-03T08:30') });
  const gone = [W.removeEntry(S, 'spends', s1), W.removeEntry(S, 'moves', m1)];
  is(G, 'after undoing both: balances as at the start', { instapay: 1250, 'cash-me': 0, 'cash-home': 2000 }, bal(S));
  W.restoreEntry(S, 'spends', gone[0]); W.restoreEntry(S, 'moves', gone[1]);
  is(G, 'redo brings them back', { instapay: 1190, 'cash-me': 200, 'cash-home': 1800 }, bal(S));
  is(G, 'a second redo adds nothing', false, W.restoreEntry(S, 'spends', gone[0]));
  W.removeEntry(S, 'spends', s1); W.removeEntry(S, 'moves', m1);
  is(G, 'settings match the start again', JSON.parse(before)['settings/settings'], toRecordsObj(S)['settings/settings']);
  is(G, 'the day keeps no entries (an empty day record stays, as today)', { spends: [], moves: [] }, { spends: S.days['2027-01-03'].spends, moves: S.days['2027-01-03'].moves });
});
const toRecordsObj = S => { const o = {}; for (const [k, r] of toRecords(S)) if (r.col !== 'meta') o[k] = r.data; return o; };

test('13 and 14. Offline on two devices, and editing at the same time', () => {
  const G = '13-14. Offline and simultaneous edits';
  const S = started(); const base = JSON.parse(JSON.stringify(S.days['2027-01-03'] || { date: '2027-01-03', spends: [] }));
  const A = structuredClone(S), B = structuredClone(S);
  const a1 = id('s'), b1 = id('s');
  W.addSpend(A, { id: a1, a: 60, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:00') });          // phone, offline
  W.addSpend(B, { id: b1, a: 20, n: 'Coffee', c: 'food', w: 'cash-me', at: at('2027-01-03T08:05') });              // PC
  W.addTransfer(B, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 200, at: at('2027-01-03T08:01') });
  const m = merge(base, A.days['2027-01-03'], B.days['2027-01-03']);
  is(G, 'both devices\u2019 entries kept, nothing clashes', { spends: [a1, b1].sort(), clash: [] }, { spends: m.data.spends.map(x => x.id).sort(), clash: m.clash });
  const M = structuredClone(S); M.days['2027-01-03'] = m.data;
  is(G, 'balances after syncing', { instapay: 1190, 'cash-me': 180, 'cash-home': 1800 }, bal(M));
  // The same entry sent twice (a resend after the connection dropped) is still one entry.
  const twice = merge(m.data, m.data, m.data);
  is(G, 'a resend is one entry', 2, twice.data.spends.length);
  // Both devices change the same spend: the server's change is kept and the other is kept for your review, never added twice.
  const A2 = structuredClone(M), B2 = structuredClone(M);
  W.editEntry(A2, 'spends', a1, { a: 65 }); W.editEntry(B2, 'spends', a1, { a: 70 });
  const c = merge(M.days['2027-01-03'], A2.days['2027-01-03'], B2.days['2027-01-03']);
  is(G, 'same spend changed on both: one copy, flagged for review', { copies: 1, clash: ['spends'] }, { copies: c.data.spends.filter(x => x.id === a1).length, clash: c.clash });
  // Two devices adding wallets at once: both wallets kept.
  const SA = structuredClone(S.settings), SB = structuredClone(S.settings);
  W.addWallet({ settings: SA }, { id: 'w-a', name: 'Savings box' }, at('2027-01-03T09:00')); W.addWallet({ settings: SB }, { id: 'w-b', name: 'Vodafone Cash', kind: 'bank' }, at('2027-01-03T09:00'));
  is(G, 'wallets added on two devices: both kept', ['cash-home', 'cash-me', 'instapay', 'w-a', 'w-b'], merge(S.settings, SA, SB).data.wallets.map(w => w.id).sort());
});

test('15. Midnight and month end, in Cairo time', () => {
  const S = started({ instapay: 1000, 'cash-home': 0, 'cash-me': 500 }, '2027-01-30T10:00'), G = '15. Month end';
  W.addSpend(S, { id: id('s'), a: 40, n: 'Late snack', c: 'food', w: 'cash-me', at: at('2027-01-31T23:59') });
  W.addSpend(S, { id: id('s'), a: 15, n: 'Water', c: 'food', w: 'cash-me', at: at('2027-02-01T00:01') });
  W.addTransfer(S, { id: id('m'), from: 'instapay', to: 'cash-me', a: 100, at: at('2027-01-31T23:58') });
  is(G, '23:59 on Jan 31 is January', 40, W.spendingBy(S, '2027-01-01', '2027-01-31').total);
  is(G, '00:01 on Feb 1 is February', 15, W.spendingBy(S, '2027-02-01', '2027-02-28').total);
  is(G, 'same in this month\u2019s money', [40, 15], [monthMoney(S, '2027-01').spent, monthMoney(S, '2027-02').spent]);
  is(G, 'a transfer at month end is not spending', 0, W.dayFigures(S, '2027-01-31').spent - 40);
  is(G, 'wallet balances carry across the month', { instapay: 900, 'cash-me': 545 }, (b => ({ instapay: b.instapay, 'cash-me': b['cash-me'] }))(bal(S)));
  is(G, 'end-of-day balance, Jan 31', 560, W.balanceHistory(S, '2027-01-31', '2027-01-31').find(w => w.id === 'cash-me').pts[0].v);
  is(G, 'summer time: a day ends at 21:00 UTC', '2027-07-15T21:00:00.000Z', new Date(W.endOfDay('2027-07-15')).toISOString());
  is(G, 'winter time: a day ends at 22:00 UTC', '2027-01-31T22:00:00.000Z', new Date(W.endOfDay('2027-01-31')).toISOString());
});

test('16. Savings goals hold money inside your wallets, and never count as spending', () => {
  const S = started(), G = '16. Savings transfers';
  S.goals.g1 = { name: 'Laptop', target: 20000, opening: 0, moves: [] };
  addMove(S.goals.g1, { id: id('g'), date: '2027-01-03', t: at('2027-01-03T12:00'), a: 1000 });
  is(G, 'wallets unchanged', 3250, total(S));
  is(G, 'a goal kept elsewhere sets nothing aside in your wallets', 0, W.reserved(S));
  S.goals.g1.w = 'cash-home';
  is(G, 'kept at home: set aside', 1000, W.reserved(S));
  is(G, 'spendable = wallets minus what is kept for goals', 2250, total(S) - W.reserved(S));
  is(G, 'a goal kept in a wallet that doesn\u2019t exist sets nothing aside', 0, (S.goals.g1.w = 'gone', W.reserved(S)));
  is(G, 'not spending', 0, spent(S));
  is(G, 'still a transfer in this month\u2019s money, as before', 1000, monthMoney(S, '2027-01').saved);
});

test('17. Payments: "Pay now" takes it from a wallet, "Already paid" takes nothing', () => {
  const S = started(), G = '17. Settled payments';
  S.settings.debts = [{ id: 'd1', name: 'Phone', monthly: 450, dueDay: 10 }, { id: 'd2', name: 'Course', monthly: 300, dueDay: 12 }];
  S.months['2027-01'] = { start: 5000, paid: { d1: 'own', d2: 'before' }, paidDetails: { d1: { a: 450, date: '2027-01-10', t: at('2027-01-10T12:00'), at: at('2027-01-10T12:00'), w: 'instapay' } } };
  is(G, 'InstaPay after Pay now', 800, bal(S).instapay);
  is(G, 'already paid leaves wallets alone', 2800, total(S));
  is(G, 'a payment is not spending', 0, spent(S));
  is(G, 'this month\u2019s money counts it once', 450, monthMoney(S, '2027-01').paidOwn);
});

test('18. Your existing records stay exactly as they were', () => {
  const G = '18. Existing data';
  const S = blank();
  S.months['2027-01'] = { start: 6000, setAt: '2027-01-01' };
  S.days['2027-01-01'] = { date: '2027-01-01', spends: [{ id: 'old1', a: 90, n: 'Lunch', c: 'food', t: at('2027-01-01T13:00') }], incomes: [{ id: 'oi', a: 500, n: 'Gift', kind: 'gift', t: 1 }], moneyLeft: 5800, moneyLeftAt: at('2027-01-01T20:00'), xp: {}, prayers: [], habits: {} };
  const mBefore = JSON.stringify(monthMoney(S, '2027-01')), recBefore = JSON.stringify(S.days);
  W.setupWallets(S, { instapay: 1250, 'cash-home': 2000, 'cash-me': 0 }, at('2027-01-03T07:00'));
  is(G, 'this month\u2019s money is unchanged', mBefore, JSON.stringify(monthMoney(S, '2027-01')));
  is(G, 'day records untouched', recBefore, JSON.stringify(S.days));
  is(G, 'old spend shown as Not specified', [{ name: 'Not specified', v: 90 }], W.spendingBy(S, '2027-01-01', '2027-01-31').byWallet.map(x => ({ name: x.name, v: x.v })));
  is(G, 'old entries never join a wallet balance', 3250, total(S));
  is(G, 'your reported money left still works', 5800, monthMoney(S, '2027-01').left);
});

test('19. Duplicates, salary and the 25th rule, archiving', () => {
  const S = started(), G = '19. Duplicates, salary, archiving';
  const s1 = id('s');
  is(G, 'the same spend twice is saved once', [true, false], [W.addSpend(S, { id: s1, a: 60, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:00') }), W.addSpend(S, { id: s1, a: 60, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-03T08:00') })]);
  W.addIncome(S, { id: id('i'), a: 12000, n: 'Salary', kind: 'salary', w: 'instapay', at: at('2027-01-26T10:00') });
  is(G, 'salary arrives in InstaPay (after the 60 Uber)', 13190, bal(S).instapay);
  is(G, 'salary from the 26th belongs to February', '2027-02', incomeMonthFor('2027-01-26'));
  is(G, 'not counted again as extra money', 0, monthMoney(S, '2027-01').extra);
  is(G, 'an empty wallet can be archived', true, W.archiveWallet(S, 'cash-me'));
  is(G, 'a wallet with money in it can\u2019t', 'Move or spend what\u2019s in it first, so no money disappears from your total.', (() => { try { W.archiveWallet(S, 'cash-home'); } catch (e) { return e.message; } })());
  is(G, 'rename keeps its history', ['Drawer at home', 2000], (W.renameWallet(S, 'cash-home', 'Drawer at home'), [W.walletState(S, 'cash-home').name, W.walletState(S, 'cash-home').current]));
  is(G, 'same records, same results', JSON.stringify(W.walletsSummary(S)), JSON.stringify(W.walletsSummary(structuredClone(S))));
});
