// The Android companion's file (android/.../Csv.kt writes this exact format) imports through the existing
// Body import, and a typed value is never replaced unless you choose to. Synthetic numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { parseCSV, planImport } = await import('../../js/import/health.js');
const csv = readFileSync(new URL('../fixtures/health-connect-export.csv', import.meta.url), 'utf8');
const kt = readFileSync(new URL('../../../android/app/src/main/java/com/ticklyegypt/level27/companion/Csv.kt', import.meta.url), 'utf8');
test('the companion writes the header that the fixture uses', () => assert.match(kt, new RegExp('HEADER = "' + csv.split('\n')[0] + '"')));
test('the file reads as daily steps and sleep, empty cells stay empty', () => {
  const r = parseCSV(csv); assert.equal(r.ok, true); assert.deepEqual(r.skipped, []);
  assert.deepEqual(r.rows, [{ date: '2026-12-30', steps: 8412, sleep: 7, rhr: null }, { date: '2026-12-31', steps: 10233, sleep: null, rhr: null }, { date: '2027-01-01', steps: null, sleep: 6.5, rhr: null }]);
});
test('a typed value for a day wins unless you choose to replace it', () => {
  const p = planImport({ '2026-12-30': { steps: 9000 } }, parseCSV(csv).rows);
  assert.equal(p.changes.find(c => c.date === '2026-12-30' && c.field === 'steps').kind, 'keep');
  assert.equal(planImport({ '2026-12-30': { steps: 9000 } }, parseCSV(csv).rows, { replace: true }).changes.find(c => c.date === '2026-12-30' && c.field === 'steps').kind, 'replace');
});
test('the companion asks for no internet access', () => assert.doesNotMatch(readFileSync(new URL('../../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8'), /android\.permission\.INTERNET/));
