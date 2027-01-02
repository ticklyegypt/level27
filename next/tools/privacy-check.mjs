// Privacy check for pushes. Level 27's repository is public, so nothing private may enter it.
// It reads the lines a push adds and stops the push when it finds:
//   - credentials: private keys, JWTs, Supabase secret or service-role keys, API tokens;
//   - email addresses other than the commit-trailer address, and Egyptian mobile numbers;
//   - any value from a private list kept OUTSIDE the repository. That list holds only salted SHA-256 hashes, one per
//     line ("salt:hash"), so the real values never appear here. Make entries with:  node privacy-check.mjs --hash 1234
// Use: node next/tools/privacy-check.mjs <from> <to>   (both git revisions; the pre-push hook passes them)
//      node next/tools/privacy-check.mjs --stdin        (checks text piped in, for tests)
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';

export const LIST = process.env.L27_PRIVATE_LIST || '/mnt/project-files/level27/privacy/private-values.txt';
const ALLOWED_EMAILS = new Set(['noreply@anthropic.com']);
const MADE_UP_EMAIL = /@(example\.(test|com|org|net)|[a-z0-9.-]+\.(test|invalid|example))$/i; // reserved names, never a real inbox
const MADE_UP_VALUE = /fake|test|example|short|dummy|sample|wrong|bad|x{4}/i;
const SKIP_FILES = /^next\/vendor\//; // third-party code, checked by its own hash in vendor.test
// Lines reviewed as false alarms: "path sha256-of-the-line", in next/tools/privacy-allow.txt.
const ALLOW = (() => { try { return new Set(readFileSync(new URL('./privacy-allow.txt', import.meta.url), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))); } catch { return new Set(); } })();
export const lineKey = (file, text) => `${file} ${createHash('sha256').update(text).digest('hex')}`;
const RULES = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ['a service-role key', /service_role["'\s:=]+["']?[A-Za-z0-9._-]{20,}/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['a Cloudflare or other API token', /\b(CF_API_TOKEN|CLOUDFLARE_API_TOKEN|PREVIEW_KEY|L27_CRON_SECRET)\s*[:=]\s*["'][^"']{8,}["']/],
  ['an Egyptian mobile number', /(?<![\d.])(\+?20|0)1[0125]\d{8}(?!\d)/],
];
const hash = (salt, v) => createHash('sha256').update(salt + ':' + v).digest('hex');
function loadList(path = LIST) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => { const [salt, h] = l.split(':'); return { salt, h }; });
}
// Numbers are compared with and without thousands separators, words in lower case.
const tokens = line => [...new Set((line.match(/[A-Za-z\u0600-\u06FF@._-]{3,}|\d[\d,]*(\.\d+)?/g) || []).flatMap(t => /\d/.test(t) ? [t, t.replace(/,/g, '')] : [t.toLowerCase()]))];

export function check(added, list = loadList()) {
  const found = [];
  added.forEach(({ file, line, text }) => {
    if (SKIP_FILES.test(file || '') || ALLOW.has(lineKey(file, text))) return;
    for (const [what, re] of RULES) { const m = text.match(re); if (m && !(what.includes('token') && MADE_UP_VALUE.test(m[0]))) found.push({ file, line, what, key: lineKey(file, text) }); }
    for (const m of text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []) if (!ALLOWED_EMAILS.has(m.toLowerCase()) && !MADE_UP_EMAIL.test(m)) found.push({ file, line, what: 'an email address', key: lineKey(file, text) });
    if (list.length) for (const t of tokens(text)) if (list.some(e => hash(e.salt, t) === e.h)) { found.push({ file, line, what: 'a value from your private list', key: lineKey(file, text) }); break; }
  });
  return found;
}
export function addedLines(diff) {
  const out = []; let file = null, n = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l.slice(4).replace(/^b\//, ''); continue; }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/); if (h) { n = +h[1]; continue; }
    if (l.startsWith('+')) { out.push({ file, line: n, text: l.slice(1) }); n++; } else if (!l.startsWith('-')) n++;
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  if (a[0] === '--hash') { for (const v of a.slice(1)) { const s = randomBytes(8).toString('hex'); console.log(`${s}:${hash(s, /\d/.test(v) ? v.replace(/,/g, '') : v.toLowerCase())}`); } process.exit(0); }
  if (a[0] !== '--stdin' && a.length < 2) { console.error('Use: node next/tools/privacy-check.mjs <from> <to>   or   --stdin   or   --hash <value>'); process.exit(2); }
  const diff = a[0] === '--stdin' ? readFileSync(0, 'utf8').split('\n').map(t => '+' + t).join('\n').replace(/^/, '+++ b/stdin\n@@ -0,0 +1 @@\n')
    : execFileSync('git', ['diff', '--no-color', '-U0', `${a[0]}..${a[1]}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const list = loadList(), found = check(addedLines(diff), list);
  if (!list.length) console.error(`privacy-check: no private list at ${LIST}; only the built-in rules ran.`);
  if (!found.length) { console.log('privacy-check: nothing private found.'); process.exit(0); }
  // The finding is named, never the value, so the check itself leaks nothing into logs.
  for (const f of found.slice(0, 50)) console.error(`privacy-check: ${f.file}:${f.line} looks like ${f.what}.${process.env.L27_PRIVACY_KEYS ? '  allow-key: ' + f.key : ''}`);
  console.error(`privacy-check: push stopped (${found.length} finding${found.length === 1 ? '' : 's'}). Replace them with made-up values. A reviewed false alarm goes in next/tools/privacy-allow.txt (run with L27_PRIVACY_KEYS=1 for its key).`);
  process.exit(1);
}
