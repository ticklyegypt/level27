// V5 agent and wallets: it points to unexplained money and never records, moves or explains money itself. Made-up amounts.
import test from 'node:test';
import assert from 'node:assert/strict';
const A = await import('../../js/agent/engine.js');
import * as W from '../../js/calc/wallets.js';
import { fromRecords } from '../../js/core/records.js';
const T = '2027-01-10', at = s => Date.parse(s + ':00+02:00');
let n = 0; const makeId = () => 'w' + (++n);
const ctx = mins => ({ T, mins, now: at('2027-01-10T00:00') + mins * 6e4, makeId });
function S0(explain) {
  const S = fromRecords([]); S.automations = {}; S.agentRuns = {};
  W.setupWallets(S, { instapay: 1250, 'cash-home': 2000, 'cash-me': 0 }, at('2027-01-03T07:00'));
  W.addTransfer(S, { id: 'm1', from: 'cash-home', to: 'cash-me', a: 300, at: at('2027-01-10T08:30') });
  W.addCheck(S, { id: 'c1', w: 'cash-me', v: 240, at: at('2027-01-10T19:00') });
  if (explain) W.explainAsSpends(S, 'c1', [{ id: 'p1', a: 60, n: 'Lunch', c: 'food' }]);
  return S;
}
const add = (S, auto) => { const r = A.saveAutomation(S, auto, { now: 1, makeId }); assert.ok(r.ok, JSON.stringify(r.problems)); return r.id; };
const nudge = { name: 'Unexplained money', trigger: { type: 'wallet_diff', time: '20:00' }, actions: [{ type: 'reconcile_nudge' }], mode: 'auto' };

test('the nudge fires once after its time when money is unexplained, and changes no money', () => {
  const S = S0(false); add(S, nudge); const before = JSON.stringify({ days: S.days, wallets: S.settings.wallets, debts: S.settings.debts, months: S.months });
  assert.equal(A.tick(S, ctx(19 * 60)).length, 0, 'not before 20:00');
  const [r] = A.tick(S, ctx(20 * 60 + 5));
  assert.equal(r.status, 'done'); assert.equal(r.steps[0].ops.length, 0);
  assert.match(r.steps[0].summary, /^One difference is waiting: Cash with me 60 EGP missing \(2027-01-10\)\. Explain it in Money, under Reconciliation/);
  assert.equal(A.tick(S, ctx(21 * 60)).length, 0, 'once a day');
  assert.equal(JSON.stringify({ days: S.days, wallets: S.settings.wallets, debts: S.settings.debts, months: S.months }), before, 'the run changed money records');
});
test('with nothing unexplained, or no wallets, it does not fire', () => {
  const S = S0(true); add(S, nudge); assert.equal(A.tick(S, ctx(20 * 60 + 5)).length, 0);
  const E = fromRecords([]); E.automations = {}; E.agentRuns = {}; add(E, nudge); assert.equal(A.tick(E, ctx(20 * 60 + 5)).length, 0);
});
test('it can run without asking, because it only shows words', () => {
  assert.equal(A.needsApproval({ mode: 'auto', actions: [{ type: 'reconcile_nudge' }] }), false);
  assert.deepEqual(A.validate(nudge, S0(false)), []);
  assert.ok(A.TEMPLATES.some(t => t.trigger.type === 'wallet_diff'));
});
