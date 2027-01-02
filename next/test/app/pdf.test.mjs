// Text PDF statements (js/import/pdf.js) with a synthetic file from test/fixtures/make-pdf.py. Needs pdfjs-dist for
// Node (the legacy build): L27_TEST_DEPS pointing at a node_modules that has it. Skipped, and said so, if it's missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const deps = process.env.L27_TEST_DEPS || '/tmp/jsd/node_modules', legacy = deps + '/pdfjs-dist/legacy/build/pdf.mjs';
const have = existsSync(legacy);
const { readPdf, lines, toGrid } = await import('../../js/import/pdf.js');
const { readRows, reconcile, preview } = await import('../../js/import/engine.js');
let pdfjs; if (have) { pdfjs = await import(pathToFileURL(legacy).href); pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(deps + '/pdfjs-dist/legacy/build/pdf.worker.mjs').href; }
const buf = readFileSync(new URL('../fixtures/statement.pdf', import.meta.url));
test('a two-page text PDF becomes table rows, with empty Debit and Credit cells kept in place', { skip: !have && 'pdfjs-dist not installed' }, async () => {
  const { rows, header } = await readPdf(buf, pdfjs);
  assert.deepEqual(rows[header], ['Date', 'Details', 'Debit', 'Credit', 'Balance']);
  assert.equal(rows.length - header - 1, 6, 'both pages read');
  assert.deepEqual(rows[header + 1], ['01/01/2027', 'Salary January', '', '12,000.00', '17,000.00']);
  assert.deepEqual(rows[header + 2], ['02/01/2027', 'Carrefour Maadi', '850.50', '', '16,149.50']);
  assert.equal(rows[0][0], 'Sample Bank - Account statement');
});
test('the import engine reads it, the balances add up, and transfers and refunds are told apart', { skip: !have && 'pdfjs-dist not installed' }, async () => {
  const { rows, header } = await readPdf(buf, pdfjs), r = readRows(rows, { header, date: 0, desc: 1, debit: 2, credit: 3, balance: 4 });
  assert.equal(r.rows.length, 6); assert.equal(reconcile(r.rows).ok, true);
  const p = preview({ days: {} }, r.rows); assert.equal(p.filter(x => x.cls === 'transfer').length, 1); assert.equal(p.filter(x => x.cls === 'refund').length, 1);
});
test('a header repeated on the next page is not read as a transaction', () => {
  const W = (page, y, items) => items.map(([x, s, w = 30]) => ({ page, x, y, w, s }));
  const words = [...W(1, 700, [[50, 'Date'], [120, 'Details'], [360, 'Debit'], [430, 'Credit']]), ...W(1, 684, [[50, '01/01/2027'], [120, 'Coffee'], [385, '95.00']]), ...W(2, 800, [[50, 'Date'], [120, 'Details'], [360, 'Debit'], [430, 'Credit']]), ...W(2, 784, [[50, '02/01/2027'], [120, 'Refund'], [455, '10.00']])];
  const { rows, header } = toGrid(lines(words)); assert.equal(rows.length - header - 1, 2); assert.deepEqual(rows.at(-1), ['02/01/2027', 'Refund', '', '10.00']);
});
test('a PDF with no table header still shows its text, one line per row', () => { const { rows, header } = toGrid(lines([{ page: 1, x: 50, y: 700, w: 60, s: 'Hello' }, { page: 1, x: 120, y: 700, w: 60, s: 'there' }])); assert.equal(header, -1); assert.deepEqual(rows, [['Hello there']]); });
