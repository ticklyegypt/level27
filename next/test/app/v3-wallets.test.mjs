// The built-in assistant answers the wallet questions from Jan 2, 2027 (section 12), on made-up records.
// Every figure comes from calc/wallets.js; nothing is moved, paid or sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, intentOf } from '../../js/intel/engine.js';
import { createAssistant, mockProvider } from '../../js/intel/assistant.js';
import * as W from '../../js/calc/wallets.js';
import { fromRecords } from '../../js/core/records.js';
const T = '2027-01-10', at = s => Date.parse(s + ':00+02:00');
function S0() {
  const S = fromRecords([]); W.setupWallets(S, { instapay: 1250, 'cash-home': 2000, 'cash-me': 0 }, at('2027-01-03T07:00'));
  W.addSpend(S, { id: 's1', a: 75, n: 'Uber', c: 'transport', w: 'instapay', at: at('2027-01-10T08:10') });
  W.addTransfer(S, { id: 'm1', from: 'cash-home', to: 'cash-me', a: 300, at: at('2027-01-10T08:30') });
  W.addCheck(S, { id: 'c1', w: 'cash-me', v: 240, at: at('2027-01-10T20:00') });
  W.explainAsSpends(S, 'c1', [{ id: 'p1', a: 35, n: 'Coffee', c: 'food' }]);
  W.explainAsUnsorted(S, 'c1', 'u1', 10);
  S.settings.debts = [{ id: 'd1', name: 'Phone', monthly: 450, dueDay: 20 }];
  S.months['2027-01'] = { start: 6000 };
  return S;
}
const ask = (S, q) => answer(S, { query: q }, T);
test('each of your wallet questions gets a wallet answer', () => {
  for (const q of ['Where is my money right now?', 'How much cash am I carrying?', 'How much money is at home?', 'What expenses remain unclassified?', 'How much did I spend through InstaPay this month?', 'Which wallet was used most?', 'What payments are approaching?', 'How much money will remain after upcoming payments?'])
    assert.equal(intentOf(q), 'wallets', q);
  assert.equal(intentOf('How much have I spent today?'), 'money', 'a plain spending question keeps the month answer');
});
test('the figures are the wallet figures', () => {
  const S = S0();
  assert.match(ask(S, 'Where is my money right now?').response.answer, /You have 3,115 EGP in your wallets: InstaPay \/ Bank 1,175 EGP, Cash with me 240 EGP, Cash at home 1,700 EGP\./);
  assert.match(ask(S, 'How much cash am I carrying?').response.answer, /You should have 240 EGP with you\. You last counted it on/);
  assert.match(ask(S, 'How much money is at home?').response.answer, /There should be 1,700 EGP at home\./);
  const un = ask(S, 'What expenses remain unclassified?').response.answer;
  assert.match(un, /15 EGP isn.t explained yet/); assert.match(un, /10 EGP of spending is marked "not sorted yet"/);
  assert.match(ask(S, 'How much did I spend through InstaPay this month?').response.answer, /you spent 75 EGP in January 2027/);
  assert.match(ask(S, 'Which wallet was used most?').response.answer, /most from InstaPay \/ Bank: 75 EGP of 120 EGP/);
  assert.match(ask(S, 'How much money will remain after upcoming payments?').response.answer, /Phone 450 EGP on day 20\. After them, 2,665 EGP would be left in your wallets\./);
});
test('asking it to move money is refused, and nothing changes', () => {
  const S = S0(), before = JSON.stringify(S);
  assert.equal(ask(S, 'Move 200 from home to my wallet').intent, 'transaction');
  assert.match(ask(S, 'Transfer 100 to InstaPay').response.answer, /I don't move, pay or send money/);
  for (const q of ['Where is my money right now?', 'What expenses remain unclassified?']) ask(S, q);
  assert.equal(JSON.stringify(S), before, 'asking changed the records');
});
test('with wallets not set up, it says how to start and guesses nothing', () => {
  assert.match(ask(fromRecords([]), 'Where is my money right now?').response.answer, /haven.t set up wallets yet/);
});
test('with money turned off for questions, nothing is read', () => {
  const r = answer(S0(), { query: 'Where is my money right now?', allowed_sources: ['tasks'] }, T);
  assert.match(r.response.answer, /turned off/); assert.equal(r.bundle.length, 0);
});
test('wallet answers stay on the device, even with an AI service turned on', async () => {
  const S = S0(); let calls = 0; const p = mockProvider('faithful'); const spy = { ...p, complete: async (...a) => { calls++; return p.complete(...a); } };
  const a = createAssistant({ getState: () => S, today: () => T, provider: spy });
  const r = await a.ask({ query: 'Where is my money right now?' });
  assert.equal(calls, 0, 'the service was asked'); assert.equal(r.meta.source, 'local');
});
