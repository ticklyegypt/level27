// Excel statements read on the device (js/import/xlsx.js), with a synthetic file made by test/fixtures/make-statements.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { readXlsx, unzip, serialToISO } = await import('../../js/import/xlsx.js');
const { readRows, preview, reconcile } = await import('../../js/import/engine.js');
const buf = readFileSync(new URL('../fixtures/statement.xlsx', import.meta.url));
test('the first sheet is read, with the bank\u2019s lines above the table kept as rows', async () => { const rows = await readXlsx(buf);
  assert.deepEqual(rows[0], ['Sample Bank']); assert.deepEqual(rows[2], ['Date', 'Details', 'Debit', 'Credit', 'Balance']); assert.equal(rows.length, 9); assert.ok(!rows.flat().includes('not read')); });
test('dates come out as days, text with & intact, numbers as written', async () => { const rows = await readXlsx(buf);
  assert.deepEqual(rows[3], ['2027-01-01', 'Salary January', '', '12000', '17000']); assert.equal(rows[8][1], 'Pharmacy & more'); assert.equal(rows[4][2], '850.5'); });
test('the import engine reads it with your column choice, and the balances add up', async () => { const rows = await readXlsx(buf), r = readRows(rows, { header: 2, date: 0, desc: 1, debit: 2, credit: 3, balance: 4 });
  assert.equal(r.rows.length, 6); assert.equal(reconcile(r.rows).ok, true); const p = preview({ days: {} }, r.rows); assert.equal(p.find(x => /savings/.test(x.desc)).cls, 'transfer'); assert.equal(p.find(x => /Refund/.test(x.desc)).cls, 'refund'); });
test('Excel day numbers: 46388 is 2027-01-01', () => assert.equal(serialToISO(46388), '2027-01-01'));
test('a file that isn\u2019t a zip is refused with a plain message', async () => { await assert.rejects(readXlsx(new TextEncoder().encode('Date,Amount\n1,2')), /isn.t an Excel file/); });
test('a password-protected entry is refused, not guessed', async () => { const b = Buffer.from(buf); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = -1; for (let i = b.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { p = dv.getUint32(i + 16, true); break; } dv.setUint16(p + 8, 1, true);
  await assert.rejects(unzip(b, n => n === b.subarray(p + 46, p + 46 + dv.getUint16(p + 28, true)).toString()), /password-protected/); });
test('a small file that would expand past 40 MB is refused, not read into memory', async () => {
  const { readXlsx } = await import('../../js/import/xlsx.js');
  const buf = (await import('node:fs')).readFileSync(new URL('../fixtures/expands.xlsx', import.meta.url));
  assert.ok(buf.length < 200e3); await assert.rejects(readXlsx(buf), /too large/);
});
