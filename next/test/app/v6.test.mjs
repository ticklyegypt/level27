// V6 Life Simulation prototype: money what-ifs on made-up records. Nothing is written back.
import test from 'node:test';
import assert from 'node:assert/strict';
const V = await import('../../js/sim/engine.js');
const { forecast } = await import('../../js/calc/money.js');
const T = '2027-03-15';
const day = (date, spends) => ({ date, spends: spends.map((a, i) => ({ id: date + i, a, c: 'food', n: 'x', t: 1 })) });
const S0 = () => ({
  settings: { debts: [{ id: 'd1', name: 'Phone', monthly: 1000, start: '2026-06', end: '2027-05' }] },
  months: { '2026-12': { start: 12000 }, '2027-01': { start: 12000 }, '2027-02': { start: 12000 }, '2027-03': { start: 12000 } },
  days: { '2026-12-10': day('2026-12-10', [6200]), '2027-01-10': day('2027-01-10', [9300]), '2027-02-10': day('2027-02-10', [7000]), '2027-03-05': day('2027-03-05', [3000]) },
  goals: { g1: { name: 'Laptop', target: 30000, opening: 5000, date: '2027-12-31', moves: [] } }, tasks: {},
});

test('the base follows the Money screen\u2019s own forecast and changes nothing', () => {
  const S = S0(), before = JSON.stringify(S), r = V.simulate(S, T), f = forecast(S, T);
  assert.equal(r.months.length, 6); assert.equal(r.months[0].mk, '2027-04'); assert.equal(Math.round(r.perDay), Math.round(f.perDay));
  assert.equal(r.months[0].end, Math.round(f.steps[0].end)); assert.equal(r.months[2].end, Math.round(f.steps[2].end));
  assert.equal(JSON.stringify(S), before);
});
test('the same records and levers always give the same months', () => { assert.deepEqual(V.simulate(S0(), T, { spendPerDay: -50 }), V.simulate(S0(), T, { spendPerDay: -50 })); });
test('payment plans stop when they end', () => { const r = V.simulate(S0(), T); assert.equal(r.months[1].payments, 1000); assert.equal(r.months[2].payments, 0); });
test('spending 50 less a day adds exactly 50 times the days of each month, carried forward', () => {
  const a = V.simulate(S0(), T), b = V.simulate(S0(), T, { spendPerDay: -50 });
  assert.equal(b.months[0].end - a.months[0].end, 50 * 30); assert.equal(b.months[1].end - a.months[1].end, 50 * 30 + 50 * 31);
});
test('moving money to savings is a transfer: spendable goes down and savings up by the same amount', () => {
  const a = V.simulate(S0(), T), b = V.simulate(S0(), T, { savePerMonth: 1000 });
  assert.equal(a.months[0].end - b.months[0].end, 1000); assert.equal(b.months[0].savings - a.months[0].savings, 1000);
  assert.equal(b.savingsEnd - a.savingsEnd, 6000);
});
test('a one-off cost lands in its month only, and a shortfall is flagged, not carried as debt', () => {
  const r = V.simulate(S0(), T, { oneOff: { mk: '2027-05', amount: 60000, label: 'Car repair' } });
  assert.equal(r.months[1].oneOff, 60000); assert.equal(r.months[0].oneOff, 0); assert.equal(r.short, '2027-05');
  assert.ok(r.months[1].end < 0); assert.ok(r.months[2].end > r.months[1].end, 'the next month starts from zero, not minus');
});
test('the range comes from the slowest and fastest past months and always contains the middle line', () => {
  const r = V.simulate(S0(), T); assert.equal(r.basis.guess, false);
  for (const m of r.months) assert.ok(m.low <= m.end && m.end <= m.high, JSON.stringify(m));
  assert.match(r.notes.join(' '), /not advice/);
});
test('with little history the range is a labelled guess', () => {
  const S = S0(); delete S.months['2026-12']; delete S.months['2027-01']; delete S.days['2026-12-10']; delete S.days['2027-01-10'];
  const r = V.simulate(S, T); assert.equal(r.basis.guess, true); assert.match(r.notes.join(' '), /guess/);
});
test('levers are kept within limits', () => {
  assert.deepEqual(V.cleanLevers({ spendPerDay: -99999, months: 40, extraIncome: 'abc' }), { spendPerDay: -2000, extraIncome: 0, savePerMonth: 0, months: 12 });
  assert.equal(V.cleanLevers({ oneOff: { mk: 'May', amount: 5 } }).oneOff, undefined);
});
test('two scenarios compared at the last month', () => {
  const c = V.compare(S0(), T, {}, { spendPerDay: -100, savePerMonth: 500 }); assert.equal(c.savingsDiff, 3000); assert.ok(c.endDiff > 0);
});
test('a savings goal: what each month needs by its date, and when a set amount gets there', () => {
  const g = S0().goals.g1, r = V.goalWhatIf(g, T, 2500); assert.equal(r.left, 25000); assert.equal(r.need, Math.ceil(25000 / 9)); assert.equal(r.reach, '2028-01');
  assert.equal(V.goalWhatIf({ target: 100, opening: 100 }, T).done, true);
});
test('countdown what-if: extra days move the end date and add their long days; none changes nothing', () => {
  const S = S0(); S.settings.longDays = [6, 0, 1]; S.settings.countdown = { label: 'Service', date: '2027-06-01', from: '2026-04-27', started: true };
  const none = V.countdownWhatIf(S, T, 0); assert.equal(none.to, '2027-06-01'); assert.equal(none.left, none.leftBefore);
  const plus = V.countdownWhatIf(S, T, 14); assert.equal(plus.to, '2027-06-15'); assert.equal(plus.left - plus.leftBefore, 14); assert.equal(plus.longDaysLeft - plus.longDaysBefore, 6);
  assert.equal(V.countdownWhatIf({ settings: {} }, T, 5), null);
});
test('learning what-if: dates only for items with hours typed, one after another', () => {
  const items = [{ id: 'a', name: 'Power BI', progress: 0.6 }, { id: 'b', name: 'SQL', progress: 0.2 }, { id: 'c', name: 'Done one', status: 'done' }, { id: 'd', name: 'No hours' }];
  const r = V.learningWhatIf(items, T, 5, { a: 10, b: 5 });
  assert.equal(r.length, 3); assert.equal(r[0].date, '2027-03-29'); assert.equal(r[1].date, '2027-04-05'); assert.equal(r[2].date, null);
  assert.ok(V.learningWhatIf(items, T, 0, { a: 10 }).every(x => x.date === null));
});
test('agent hand-off: drafts only reminders, valid for the builder, and saves nothing', async () => {
  const A = await import('../../js/agent/engine.js'); const S = S0(), before = JSON.stringify(S);
  const d = V.agentDrafts(S, T, { savePerMonth: 800, spendPerDay: 400, months: 6 });
  assert.ok(d.length >= 1); assert.ok(d.every(x => x.auto.actions.every(a => A.riskOf(a) === 'none'))); assert.ok(d.every(x => A.validate(x.auto, S).length === 0));
  assert.ok(d.some(x => /800 EGP/.test(x.auto.actions[0].text))); assert.equal(JSON.stringify(S), before);
  assert.equal(V.agentDrafts(S0(), T, { months: 6, extraIncome: 50000 }).length, 0);
});
