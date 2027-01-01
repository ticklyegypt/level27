// V4 Connected Ecosystem foundations: connector hub, synthetic calendar and Health Connect, statement import engine.
// Synthetic data only. Run: node --test test/app/v4.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const { createHub, flagsFor, withRetry } = await import('../../js/connect/core.js');
const { syntheticCalendar, sampleCalendarServer, occurrences, cairo, syntheticHealthConnect } = await import('../../js/connect/synthetic.js');
const { table, readRows, preview, reconcile, importBatch, undoBatch, classify } = await import('../../js/import/engine.js');

const ON = { connections: true, calendar: true, statements: true, health: true };
const hubWith = (c, flags = ON) => createHub({}, [c], { flags, now: (() => { let t = 1e12; return () => (t += 1000); })() });

// ---- calendar ----
test('calendar synced twice makes no duplicates', async () => { const h = hubWith(syntheticCalendar()); await h.connect('calendar');
  const r1 = await h.sync('calendar'), r2 = await h.sync('calendar');
  assert.equal(r1.added, 3); assert.deepEqual([r2.added, r2.changed, r2.removed], [0, 0, 0]); assert.equal(h.records('calendar').length, 3); });
test('incremental sync picks up one changed event and one cancellation, nothing else', async () => { const cal = syntheticCalendar(), h = hubWith(cal); await h.connect('calendar'); await h.sync('calendar');
  cal.server.put({ ...cal.server.events.e3, summary: 'Dentist (moved)' }); cal.server.put({ ...cal.server.events.e2, status: 'cancelled' });
  const r = await h.sync('calendar'); assert.equal(r.mode, 'incremental'); assert.deepEqual([r.added, r.changed, r.removed], [0, 1, 1]);
  assert.equal(h.records('calendar').find(x => x.externalId === 'e3').data.summary, 'Dentist (moved)'); assert.ok(!h.records('calendar').some(x => x.externalId === 'e2')); });
test('a weekly event repeats 4 times, in Cairo time', () => { const s = sampleCalendarServer(), occ = occurrences(s.events.e1, '2027-01-01', '2027-03-01');
  assert.equal(occ.length, 4); assert.deepEqual(occ.map(o => o.date), ['2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08']); assert.equal(occ[0].time, '11:00'); assert.equal(new Set(occ.map(o => o.id)).size, 4); });
test('all-day events keep their day and have no time', () => { const o = occurrences(sampleCalendarServer().events.e2, '2027-01-01', '2027-02-01'); assert.deepEqual([o.length, o[0].date, o[0].allDay, o[0].time], [1, '2027-01-25', true, null]); });
test('cancelled events produce nothing', () => assert.equal(occurrences(sampleCalendarServer().events.e4, '2027-01-01', '2027-02-01').length, 0));
test('Cairo time follows the time-zone rules (22:30 UTC is the next Cairo day)', () => assert.deepEqual(cairo('2027-01-20T22:30:00Z'), { date: '2027-01-21', time: '00:30' }));
test('a busy service is retried with backoff and then succeeds', async () => { const cal = syntheticCalendar(); cal.server.failNext = 2; const h = hubWith(cal); await h.connect('calendar'); const r = await h.sync('calendar'); assert.deepEqual(r.errors, []); assert.equal(r.added, 3); });
test('retries stop for errors that are not temporary', async () => { let n = 0; await assert.rejects(withRetry(async () => { n++; throw new Error('bad'); }, { sleep: async () => {} })); assert.equal(n, 1); });
test('access taken back: the connection shows it, and the other connectors keep working', async () => { const cal = syntheticCalendar(), hc = syntheticHealthConnect({ permission: 'ask', days: { '2027-01-19': { steps: 8000 } } });
  const h = createHub({}, [cal, hc], { flags: ON }); await h.connect('calendar'); await h.connect('health', { ok: true }); cal.server.revoked = true;
  const [a, b] = await h.syncAll(); assert.equal(h.status('calendar').status, 'revoked'); assert.equal(a.errors.length, 1); assert.deepEqual(b.errors, []); assert.equal(h.status('health').status, 'connected'); });
test('disconnect keeps what was brought in unless you ask to remove it', async () => { const h = hubWith(syntheticCalendar()); await h.connect('calendar'); await h.sync('calendar');
  await h.disconnect('calendar'); assert.equal(h.status('calendar').status, 'off'); assert.equal(h.records('calendar').length, 3);
  await h.disconnect('calendar', { removeRecords: true }); assert.equal(h.records('calendar').length, 0); });
test('a switched-off connector cannot be connected, and the account keeps every connector off', async () => { const h = hubWith(syntheticCalendar(), { calendar: false });
  await assert.rejects(h.connect('calendar'), /switched off/); assert.deepEqual(Object.values(flagsFor('account', { calendar: true, health: true })).filter(Boolean), []); assert.equal(flagsFor('demo', { gmail: true }).gmail, false); });
test('the calendar connector is read-only', () => { const c = syntheticCalendar(); assert.equal(c.readOnly, true); assert.deepEqual(c.scopes, ['calendar.events.readonly']); assert.equal(typeof c.write, 'undefined'); });

// ---- Health Connect permission states ----
test('Health Connect: denied, granted, revoked', async () => { const dev = { permission: 'ask', days: { '2027-01-19': { steps: 8000, sleep: 7 } } }, hc = syntheticHealthConnect(dev), h = hubWith(hc);
  const denied = await h.connect('health', { ok: false }); assert.equal(denied.status, 'off'); assert.match(denied.lastError, /Manual entry still works/);
  await h.connect('health', { ok: true }); assert.equal((await h.sync('health')).added, 1);
  dev.permission = 'revoked'; const r = await h.sync('health'); assert.equal(h.status('health').status, 'revoked'); assert.equal(r.errors.length, 1); assert.equal(h.records('health').length, 1); });

// ---- statements: the spec's synthetic 20-row statement ----
function statement() {
  const rows = [['Date', 'Details', 'Debit', 'Credit', 'Balance']]; let bal = 5000; const add = (d, t, db, cr) => { bal = Math.round((bal - (db || 0) + (cr || 0)) * 100) / 100; rows.push([d, t, db ? String(db) : '', cr ? String(cr) : '', bal.toFixed(2)]); };
  add('01/01/2027', 'Salary January', 0, 12000); add('02/01/2027', 'Carrefour Maadi', 850.5, 0); add('03/01/2027', 'Uber trip', 120, 0); add('03/01/2027', 'Uber trip', 120, 0);
  add('04/01/2027', 'Vodafone bill', 300, 0); add('05/01/2027', 'Transfer to savings account (own account)', 2000, 0); add('06/01/2027', 'Talabat order', 240, 0); add('07/01/2027', 'Refund Noon order', 0, 450);
  add('08/01/2027', 'Cinema tickets', 360, 0); add('09/01/2027', 'Pharmacy', 180.25, 0); add('10/01/2027', 'Fuel station', 600, 0); add('11/01/2027', 'Freelance design', 0, 1500);
  add('12/01/2027', 'Amazon purchase', 999, 0); add('13/01/2027', 'Electricity', 410, 0); add('14/01/2027', 'Coffee', 95, 0); add('15/01/2027', 'Transfer from my savings (own account)', 0, 1000);
  add('16/01/2027', 'Gym membership', 700, 0); add('17/01/2027', 'Restaurant', 520, 0); add('18/01/2027', 'Fawry payment', 250, 0); add('19/01/2027', 'Bakery', 60, 0);
  return rows.map(r => r.join('\t')).join('\n');
}
const MAP = { header: 0, date: 0, desc: 1, debit: 2, credit: 3, balance: 4 };
const emptyState = () => ({ days: { '2027-01-14': { date: '2027-01-14', spends: [{ id: 'm1', a: 95, c: 'food', n: 'Coffee by hand', t: 1 }], incomes: [] } } });
test('20 pasted rows are read with your column choice', () => { const r = readRows(table(statement()), MAP); assert.equal(r.ok, true); assert.equal(r.rows.length, 20); assert.deepEqual(r.skipped, []); });
test('every kind of money is told apart', () => { const rows = readRows(table(statement()), MAP).rows, by = k => rows.filter(r => classify(r) === k).length;
  assert.deepEqual({ expense: by('expense'), salary: by('salary'), income: by('income'), refund: by('refund'), transfer: by('transfer') }, { expense: 15, salary: 1, income: 1, refund: 1, transfer: 2 }); });
test('the statement balances check out', () => { const rc = reconcile(readRows(table(statement()), MAP).rows); assert.equal(rc.checked, true); assert.equal(rc.ok, true); assert.equal(rc.opening, 5000); });
test('a balance that does not add up is shown, not hidden', () => { const rows = readRows(table(statement()), MAP).rows; rows[5].a += 10; const rc = reconcile(rows); assert.equal(rc.ok, false); assert.equal(Math.abs(rc.difference), 10); });
test('preview: duplicates and hand-typed matches stay unticked, transfers and income are not ticked', () => { const p = preview(emptyState(), readRows(table(statement()), MAP).rows);
  assert.equal(p.filter(r => r.kind === 'twice').length, 1); assert.equal(p.find(r => r.desc === 'Coffee').kind, 'maybe');
  assert.ok(!p.filter(r => r.cls === 'transfer' || r.cls === 'salary' || r.cls === 'income').some(r => r.pick)); assert.ok(p.find(r => r.cls === 'refund').pick); });
test('import, import again, undo: added once, never twice, and undo removes exactly that batch', () => { const S = emptyState(), p = preview(S, readRows(table(statement()), MAP).rows), picks = p.map((r, i) => r.pick ? i : -1).filter(i => i >= 0);
  const a = importBatch(S, p, picks, { id: 'b1', at: 1 }); const count = () => Object.values(S.days).reduce((n, d) => n + (d.spends || []).length + (d.incomes || []).length, 0);
  assert.equal(a.added, picks.length); const after = count();
  const p2 = preview(S, readRows(table(statement()), MAP).rows); assert.equal(p2.filter(r => r.pick).length, 0); const b = importBatch(S, p2, picks, { id: 'b2', at: 2 }); // the same rows ticked again on purpose assert.equal(b.added, 0); assert.equal(count(), after);
  assert.equal(undoBatch(S, 'b1', 3), a.added); assert.equal(count(), 1); assert.equal(S.importBatches.b1.undone, 3); assert.equal(undoBatch(S, 'b1'), 0);
  assert.ok(S.days['2027-01-14'].spends.some(x => x.id === 'm1'), 'a hand-typed spend was removed'); });
test('transfers between your own accounts are never saved as income or spending, even if ticked', () => { const S = emptyState(), p = preview(S, readRows(table(statement()), MAP).rows);
  const tr = p.map((r, i) => r.cls === 'transfer' ? i : -1).filter(i => i >= 0); const out = importBatch(S, p, tr, { id: 'b3', at: 1 }); assert.equal(out.added, 0); assert.equal(out.skipped.length, 2); });
test('a refund is saved as a refund, not as earnings', () => { const S = emptyState(), p = preview(S, readRows(table(statement()), MAP).rows), i = p.findIndex(r => r.cls === 'refund');
  importBatch(S, p, [i], { id: 'b4', at: 1 }); assert.equal(S.days['2027-01-07'].incomes[0].kind, 'refund'); });
test('without a date or amount column, nothing is read', () => assert.equal(readRows(table(statement()), { date: 0 }).ok, false));
