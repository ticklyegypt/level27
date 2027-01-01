// Phase 6: money calculations tested on small, hand-checked scenarios, plus the statement import and the Money screen.
import { IDBFactory } from 'fake-indexeddb';
globalThis.addEventListener = () => {}; globalThis.location = { hash: '#/money' };
globalThis.document = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const M = await import('../../js/calc/money.js');
const B = await import('../../js/import/bank.js');
const st = await import('../../js/core/store.js');
const { today } = await import('../../js/core/time.js');
const money = await import('../../js/screens/money.js');
let pass = 0, fail = 0;
const test = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || 'not equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
const day = (date, o = {}) => ({ date, spends: [], incomes: [], ...o });
const S0 = (o = {}) => ({ months: {}, days: {}, goals: {}, settings: { debts: [] }, ...o });

await test('Income, spending and carry-over: December leftover carries into January', () => {
  const S = S0({ months: { '2026-12': { start: 10000, setAt: '2026-12-01' }, '2027-01': { start: 12000, setAt: '2027-01-01' } },
    days: { '2026-12-10': day('2026-12-10', { spends: [{ id: 'a', a: 7000 }] }), '2027-01-05': day('2027-01-05', { spends: [{ id: 'b', a: 500 }] }) } });
  const dec = M.monthMoney(S, '2026-12'), jan = M.monthMoney(S, '2027-01');
  eq(dec.expected, 3000, 'december left'); eq(jan.carry, 3000, 'carried'); eq(jan.total, 15000); eq(jan.expected, 14500);
});
await test('Carry-over uses the reported figure when there is one, and never goes below 0', () => {
  const S = S0({ months: { '2026-12': { start: 5000 }, '2027-01': { start: 8000 } },
    days: { '2026-12-20': day('2026-12-20', { moneyLeft: 1200, moneyLeftAt: 5 }), '2026-12-25': day('2026-12-25', { spends: [{ id: 'x', a: 200, t: 9 }] }) } });
  eq(M.monthMoney(S, '2027-01').carry, 1000, 'report 1200 minus 200 after it');
  const S2 = S0({ months: { '2026-12': { start: 1000 }, '2027-01': { start: 8000 } }, days: { '2026-12-03': day('2026-12-03', { spends: [{ id: 'y', a: 3000 }] }) } });
  eq(M.monthMoney(S2, '2027-01').carry, 0, 'no negative carry');
});
await test('Finding 30: spending later on the day of a report counts, spending before it does not', () => {
  const S = S0({ months: { '2027-01': { start: 9000 } }, days: { '2027-01-03': day('2027-01-03', { moneyLeft: 4000, moneyLeftAt: 100, spends: [{ id: 'early', a: 300, t: 50 }, { id: 'late', a: 250, t: 150 }] }) } });
  eq(M.monthMoney(S, '2027-01').left, 3750);
});
await test('Savings transfers move money without counting twice; total money stays the same', () => {
  const S = S0({ months: { '2027-01': { start: 10000 } }, goals: { g: { target: 5000, opening: 1000, moves: [{ id: 'm1', date: '2027-01-02', a: 2000 }, { id: 'm2', date: '2027-01-04', a: -500 }] } } });
  const mm = M.monthMoney(S, '2027-01');
  eq(mm.expected, 8500, 'spendable'); eq(M.goalBalance(S.goals.g), 2500, 'goal'); eq(mm.expected + M.savingsTotal(S.goals), 11000, 'total = income + saved before');
  eq(M.addMove(S.goals.g, { id: 'm1', date: '2027-01-02', a: 2000 }), false, 'same transfer twice is kept once');
});
await test('Payments: only a tapped payment counts; "Already settled" does not come off again', () => {
  const debts = [{ id: 'p', name: 'Phone', monthly: 1200, dueDay: 5, start: '2026-06' }, { id: 'q', name: 'Course', monthly: 800, dueDay: 10, start: '2026-06' }];
  const S = S0({ settings: { debts }, months: { '2027-01': { start: 10000, paid: {} } } });
  let mm = M.monthMoney(S, '2027-01'); eq([mm.paidOwn, mm.owed, mm.expected], [0, 2000, 10000], 'nothing tapped yet');
  S.months['2027-01'].paid = { p: 'own', q: 'before' }; mm = M.monthMoney(S, '2027-01');
  eq([mm.paidOwn, mm.owed, mm.expected], [1200, 0, 8800], 'own comes off, before does not');
});
await test('Debt tracking: months left and amount still to pay, and a stopped payment drops out', () => {
  const d = { id: 'p', name: 'Phone', monthly: 1200, dueDay: 5, start: '2026-06', end: '2027-03', total: 12000 };
  const S = S0({ settings: { debts: [d] }, months: { '2027-01': { start: 1, paid: { p: 'own' } } } });
  const ds = M.debtStatus(S, d, '2027-01'); eq([ds.monthsLeft, ds.remaining], [2, 2400]);
  eq(M.debtsDue([{ ...d, end: '2026-12' }], '2027-01').length, 0, 'stopped');
});
await test('Other money in counts on its date, and after a report it adds to Money left', () => {
  const S = S0({ months: { '2027-01': { start: 6000 } }, days: { '2027-01-02': day('2027-01-02', { moneyLeft: 5000, moneyLeftAt: 10 }), '2027-01-03': day('2027-01-03', { incomes: [{ id: 'i', a: 700, n: 'Gift', t: 20 }] }) } });
  const mm = M.monthMoney(S, '2027-01'); eq([mm.extra, mm.total, mm.expected, mm.left], [700, 6700, 6700, 5700]);
});
await test('The late-income rule is kept: money set after the 25th with next month empty belongs to next month', () => {
  const S = S0({ months: { '2026-12': { start: 11000, setAt: '2026-12-27' } } });
  eq(M.incomeOf(S.months, '2026-12'), 0); eq(M.incomeOf(S.months, '2027-01'), 11000);
});
await test('Spending analytics add up to the month total and compare with earlier months', () => {
  const S = S0({ months: { '2026-12': { start: 1 }, '2027-01': { start: 1 } }, days: {
    '2026-12-05': day('2026-12-05', { spends: [{ id: 'a', a: 900, c: 'food' }, { id: 'b', a: 300, c: 'transport' }] }),
    '2027-01-02': day('2027-01-02', { spends: [{ id: 'c', a: 400, c: 'food' }] }), '2027-01-09': day('2027-01-09', { spends: [{ id: 'd', a: 100, c: 'fun' }] }) } });
  const s = M.spendingStats(S, '2027-01', '2027-01-10');
  eq(Math.round(s.cats.reduce((a, c) => a + c.v, 0)), 500, 'categories add up'); eq(s.cats.find(c => c.k === 'food').usual, 900); eq(s.weeks.reduce((a, w) => a + w.v, 0), 500, 'weeks add up');
  eq(s.weeks.map(w => w.from), ['2027-01-02', '2027-01-09'], 'weeks start on Saturday'); eq(s.biggest[0].a, 400);
  const j = M.spendingStats(S0({ months: { '2027-01': { start: 1 } }, days: { '2027-01-01': day('2027-01-01', { spends: [{ id: 'e', a: 50 }] }) } }), '2027-01', '2027-01-01');
  eq(j.weeks.map(w => w.from), ['2027-01-01'], 'a week that began last month is shown from the 1st');
});
await test('Cash flow: ends where the month-end forecast ends, and unsettled payments come off on their due day', () => {
  const S = S0({ settings: { debts: [{ id: 'p', name: 'Phone', monthly: 1000, dueDay: 20, start: '2026-01' }] }, months: { '2027-01': { start: 9000 } }, days: { '2027-01-10': day('2027-01-10', { spends: [{ id: 's', a: 1000 }] }) } });
  const cf = M.cashflow(S, '2027-01-10'), f = M.forecast(S, '2027-01-10');
  ok(Math.abs(cf.end - f.endThis) < 0.01, `${cf.end} vs ${f.endThis}`); eq(cf.pts.find(p => p.pay).date, '2027-01-20'); eq(cf.pts.length, 22);
});
await test('Statement parsing: debit and credit columns, day-first dates, header lines above the table', () => {
  const csv = 'Account,1234\nDate,Description,Debit,Credit\n03/01/2027,UBER TRIP,85.50,\n04/01/2027,Salary,,12000\n05/01/2027,"Talabat, order",230,\n31/01/2027,bad,abc,';
  const r = B.parseStatement(csv); ok(r.ok, r.why);
  eq(r.rows.map(x => [x.date, x.dir, x.a]), [['2027-01-03', 'out', 85.5], ['2027-01-04', 'in', 12000], ['2027-01-05', 'out', 230]]); eq(r.skipped.length, 1);
  eq(B.parseStatement('Date,Amount,Details\n2027-01-03,-1,250.00,x').rows.length, 1, 'year-first');
  eq(B.date('03/04/2027', 'mdy'), '2027-03-04'); eq(B.date('31/02/2027'), null, 'no impossible dates');
  eq([B.amount('(300)'), B.amount('1,250.50'), B.amount('EGP 80-')], [-300, 1250.5, -80]);
});
await test('Duplicates: already imported, twice in one file and typed in by hand are left unticked', () => {
  const rows = B.parseStatement('Date,Description,Amount\n2027-01-03,UBER,-85\n2027-01-03,UBER,-85\n2027-01-04,Cafe,-60\n2027-01-05,Vodafone,-300\n2027-01-06,Refund,50').rows;
  const S = S0({ days: { '2027-01-03': day('2027-01-03'), '2027-01-05': day('2027-01-05', { spends: [{ id: 'h', a: 300, n: 'Phone bill' }] }), '2027-01-04': day('2027-01-04') } });
  S.days['2027-01-04'].spends.push({ id: 'old', a: 60, src: B.keyOf(rows[2]) });
  const plan = B.planStatement(S, rows);
  eq(plan.map(x => x.kind), ['new', 'twice', 'imported', 'maybe', 'new']); eq(plan.map(x => x.pick), [true, false, false, false, false], 'money in unticked');
  eq([B.guessCat('UBER TRIP'), B.guessCat('VODAFONE EG'), B.guessCat('talabat')], ['transport', 'bills', 'food']);
});
await test('Old records are kept: the seed months, payments and goals read the same after Phase 6', async () => {
  await st.boot({ idb: new IDBFactory(), delay: 0, lock: f => f(), noChannel: true, noTimers: true });
  const S = st.state(), mk = today().slice(0, 7), mm = M.monthMoney(S, mk);
  ok(mm.total > 0 && Number.isFinite(mm.expected), 'month works'); eq(mm.extra, 0, 'no extra income in the seed'); ok((S.settings.debts || []).length >= 2, 'payments kept');
  const html = money.render(S); ok(!/undefined|NaN/.test(html), 'no undefined or NaN'); ok(html.includes('Where it goes') && html.includes('Day by day to the 1st'), 'new cards');
});
console.log(`\n${pass} of ${pass + fail} passed`); process.exit(fail ? 1 : 0);
