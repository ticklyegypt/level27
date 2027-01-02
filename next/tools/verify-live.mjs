// Checks that the live site serves exactly what main holds: every file the offline copy lists, byte for byte,
// plus the root app page. Reads public pages only; sends nothing and signs in to nothing.
// Use: node next/tools/verify-live.mjs [ref=origin/main] [site=https://level27.ticklyegypt.com] [waitMinutes=0]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const [ref = 'origin/main', site = 'https://level27.ticklyegypt.com', wait = '0'] = process.argv.slice(2);
const git = p => execFileSync('git', ['show', `${ref}:${p}`], { maxBuffer: 1 << 28 });
const sha = b => createHash('sha256').update(b).digest('hex');
const get = async p => { const r = await fetch(`${site}/${p}?check=${Date.now()}`, { cache: 'no-store', redirect: 'follow' }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };
const sw = git('next/sw.js').toString();
const shell = JSON.parse(sw.match(/SHELL = (\[.*?\]);/s)[1]).map(f => 'next/' + f.replace(/^\.\//, ''));
const files = ['index.html', 'next/sw.js', ...shell.filter(f => !/config\.js$/.test(f))];
const until = Date.now() + +wait * 60000;
for (;;) { const live = await get('next/sw.js'); if (live.status === 200 && sha(live.body) === sha(git('next/sw.js'))) break;
  if (Date.now() > until) { console.error(`live next/sw.js does not match ${ref} yet`); process.exit(1); } await new Promise(r => setTimeout(r, 20000)); }
const bad = [];
for (const f of files) { let want; try { want = git(f); } catch { bad.push(`${f}: not in ${ref}`); continue; }
  const live = await get(f); if (live.status !== 200) bad.push(`${f}: HTTP ${live.status}`); else if (sha(live.body) !== sha(want)) bad.push(`${f}: different from ${ref}`); }
console.log(`verify-live: ${files.length - bad.length} of ${files.length} files match ${ref} (${sw.match(/CACHE = '([^']+)'/)[1]}).`);
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
