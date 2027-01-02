// V4 in Money: Excel and text-PDF statements go through the same checks as a CSV. Made-up statement files only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const F = await import('../../js/import/files.js'), B = await import('../../js/import/bank.js'), X = await import('../../js/import/xlsx.js'), P = await import('../../js/import/pdf.js');
const file = (name, bytes) => ({ name, text: async () => Buffer.from(bytes).toString('utf8'), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const xlsx = readFileSync(new URL('../fixtures/statement.xlsx', import.meta.url)), pdf = readFileSync(new URL('../fixtures/statement.pdf', import.meta.url));
test('file kinds by name', () => { assert.equal(F.kindOf('a.CSV'), 'csv'); assert.equal(F.kindOf('b.xlsx'), 'xlsx'); assert.equal(F.kindOf('c.pdf'), 'pdf'); assert.equal(F.kindOf('d.doc'), null); });
test('CSV text keeps commas and quotes inside cells, and a line break in a cell becomes a space', () => assert.equal(F.toCsv([['a,b', 'say "hi"', 'x\ny'], ['1', '', '3']]), '"a,b","say ""hi""",x y\n1,,3'));
test('an Excel statement reads through the same bank-import rules as a CSV: rows, directions, duplicates', async () => {
  const text = await F.statementText(file('statement.xlsx', xlsx), { readXlsx: X.readXlsx }), r = B.parseStatement(text);
  assert.equal(r.ok, true, r.why); assert.equal(r.rows.length, 6);
  assert.ok(r.rows.some(x => x.dir === 'in' && x.a === 12000), 'salary as money in'); assert.ok(r.rows.some(x => x.dir === 'out' && x.a === 850.5));
  const plan = B.planStatement({ days: {}, settings: {} }, r.rows); assert.equal(plan.length, 6);
  assert.ok(plan.filter(x => x.dir === 'in').every(x => !x.pick), 'money in starts unticked, as for a CSV');
});
const deps = process.env.L27_TEST_DEPS || '/tmp/jsd/node_modules', legacy = deps + '/pdfjs-dist/legacy/build/pdf.mjs';
test('a text PDF statement reads through the same rules', { skip: !existsSync(legacy) && 'pdfjs-dist is not installed here' }, async () => {
  const pdfjs = await import(pathToFileURL(legacy).href); pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(deps + '/pdfjs-dist/legacy/build/pdf.worker.mjs').href;
  const text = await F.statementText(file('statement.pdf', pdf), { readPdf: b => P.readPdf(b, pdfjs) }), r = B.parseStatement(text);
  assert.equal(r.ok, true, r.why); assert.ok(r.rows.length >= 5, 'rows ' + r.rows.length);
});
test('a PDF with no table is refused with a plain reason, before anything is read into Money', async () => {
  await assert.rejects(F.statementText(file('scan.pdf', new Uint8Array([1])), { readPdf: async () => ({ rows: [], header: -1 }) }), /No table was found in this PDF/);
});
test('Money offers CSV, Excel and PDF and reads them through files.js', () => {
  const src = readFileSync(new URL('../../js/screens/money.js', import.meta.url), 'utf8');
  assert.match(src, /accept="\.csv,text\/csv,text\/plain,\.xlsx,[^"]*\.pdf,application\/pdf" data-bank-file/); assert.match(src, /F\.statementText\(file\)/);
});
