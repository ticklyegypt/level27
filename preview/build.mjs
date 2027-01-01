// Build an isolated preview of a branch for Cloudflare Pages (or any static host).
//   Cloudflare Pages settings: build command `node preview/build.mjs`, output directory `preview-dist`.
// The preview is the demo only: sample data, no account, no network. This script leaves out every file that could
// reach the real account (live.html, config.js, the server functions, the old root entry), points the address's
// root at the demo, and adds headers that block all network calls and keep search engines out.
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'preview-dist');
const LEAVE_OUT = [/^next\/live\.html$/, /^next\/vendor\/supabase\//, /^android\//, /^calendar\//, /^worker\//, /^config\.js$/, /^next\/config\.js$/, /^push\//, /^link\//, /^v2-entry\.js$/, /^CNAME$/, /node_modules/, /^\.git/, /^preview/, /^next\/db\//, /^next\/test\/(app|sync|backup|dom)\//, /^next\/backup-lock/, /\.md$/];
if (out.startsWith(root + '/preview-dist')) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let kept = 0, left = [];
for (const f of walk(root)) { const rel = relative(root, f).split('\\').join('/'); if (rel.startsWith('preview-dist/')) continue; if (LEAVE_OUT.some(re => re.test(rel))) { left.push(rel); continue; } if (rel === 'index.html' || rel === 'sw.js' || rel === 'manifest.json') continue; mkdirSync(dirname(join(out, rel)), { recursive: true }); cpSync(f, join(out, rel)); kept++; }
// The address's root opens the demo. No old service worker at the root, so nothing from the live app is cached here.
writeFileSync(join(out, 'index.html'), '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Level 27 preview</title><meta http-equiv="refresh" content="0; url=./next/#/today"><p><a href="./next/#/today">Open the Level 27 preview (sample data)</a></p>');
writeFileSync(join(out, '_headers'), `/*
  X-Robots-Tag: noindex, nofollow
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-cache
`);
// Optional: PREVIEW_AI_URL (your Workers AI Worker, https only) lets the preview's Ask screen call that one address.
const ai = process.env.PREVIEW_AI_URL || '';
if (ai) {
  const u = new URL(ai); if (u.protocol !== 'https:') { console.error('PREVIEW_AI_URL must be https.'); process.exit(1); }
  const page = join(out, 'next/index.html'); let h = readFileSync(page, 'utf8');
  h = h.replace("connect-src 'none'", `connect-src ${u.origin}`).replace('<script type="module"', '<script src="preview-config.js"></script><script type="module"');
  writeFileSync(page, h); writeFileSync(join(out, 'next/preview-config.js'), `window.L27_PREVIEW = ${JSON.stringify({ aiUrl: u.href })};\n`);
  writeFileSync(join(out, '_headers'), readFileSync(join(out, '_headers'), 'utf8').replace("connect-src 'none'", `connect-src ${u.origin}`));
}
// The test page's "Check every screen" can run here, so branch layouts get measured in a real browser.
// Nothing in the output may name the account entry or any Supabase address: every text file is read whole.
const TEXT = /\.(html|m?js|css|json|txt|webmanifest|svg|map)$/i;
const bad = walk(out).map(f => relative(out, f)).filter(rel => /(^|\/)(live\.html|config\.js)$/.test(rel) || TEXT.test(rel) && /supabase\.co|dzqomqvycernyvigxost/i.test(readFileSync(join(out, rel), 'utf8')));
if (bad.length) { console.error('Refusing to build: these files could reach the account:', bad); process.exit(1); }
console.log(`Preview built in preview-dist: ${kept} files kept, ${left.length} left out (account entry, server code, tests, notes).`);
