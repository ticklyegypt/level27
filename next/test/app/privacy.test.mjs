// The pre-push privacy check, on made-up values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { check, addedLines } from '../../tools/privacy-check.mjs';
const entry = v => { const salt = 'abc123'; return { salt, h: createHash('sha256').update(salt + ':' + v).digest('hex') }; };
const list = [entry('4321'), entry('zanzibar')];
const lines = t => t.split('\n').map((text, i) => ({ file: 'next/x.js', line: i + 1, text }));
test('values on the private list are found with or without a thousands separator, and the value is never printed', () => {
  const f = check(lines('start: 4,321\nok: 1432\nplace: Zanzibar'), list);
  assert.deepEqual(f.map(x => [x.line, x.what]), [[1, 'a value from your private list'], [3, 'a value from your private list']]);
  assert.ok(!JSON.stringify(f).includes('4321') && !JSON.stringify(f).includes('4,321'));
});
test('credentials, real emails and mobile numbers are found; made-up ones are not', () => {
  // The fake credentials are put together at run time, so this file itself passes the check.
  const j = ['eyJhbGciOiJIUzI1NiJ9', 'eyJyb2xlIjoic2VydmljZV9yb2xlIn0', 'abcdefghijklmnop'].join('.');
  const f = check(lines([
    `const k = '${j}';`,
    'sb_' + 'secret_abcdefghijklmnop', '-----BEGIN ' + 'PRIVATE KEY-----', 'PREVIEW_' + "KEY: 'h8Jq2LmZ9pQx'",
    'mail me at someone' + '@' + 'gmail.com', 'call 010' + '12345678',
    "PREVIEW_KEY: 'short-key'", 'x@example.test', 'Co-Authored-By: Claude <noreply@anthropic.com>', 'timeout 15000', 'order 7712345678901'].join('\n')), []);
  assert.deepEqual(f.map(x => x.line), [1, 2, 3, 4, 5, 6]);
});
test('only added lines of a diff are read', () => {
  const d = ['+++ b/a.js', '@@ -1,2 +1,2 @@', '-old 4321', '+new 4321', ' same'].join('\n');
  assert.deepEqual(addedLines(d), [{ file: 'a.js', line: 1, text: 'new 4321' }]);
  assert.equal(check(addedLines(d), list).length, 1);
});
test('vendored third-party code is skipped', () => {
  assert.equal(check([{ file: 'next/vendor/pdfjs/pdf.worker.min.mjs', line: 1, text: 'a=4321' }], list).length, 0);
});
