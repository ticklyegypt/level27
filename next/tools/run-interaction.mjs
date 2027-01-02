// Runs the 96+ interaction tests of next/test.html in the Chrome that GitHub's runner already has (nothing is
// installed for it). Serves the demo-only preview build from this machine; no account, no network beyond localhost.
// Use (on GitHub's runner): node preview/build.mjs && node next/tools/run-interaction.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { chromium } from 'playwright-core';
const root = join(process.cwd(), 'preview-dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, r) => {
  let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise(ok => server.on('listening', ok));
const port = server.address().port;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Africa/Cairo' })).newPage();
page.on('pageerror', e => console.log('page error:', e.message));
await page.route(u => !/^http:\/\/127\.0\.0\.1:/.test(u.href), r => r.abort()); // nothing leaves this machine
await page.goto(`http://127.0.0.1:${port}/next/test.html?it=1`);
await page.waitForFunction(() => window.IT, null, { timeout: 8 * 60000 });
const summary = await page.evaluate(() => window.IT), fails = await page.$$eval('#itout li.bad', l => l.map(x => x.textContent));
console.log(summary); fails.forEach(f => console.log(f));
// Then every screen at 360, 390, 768, 1280 and 1600 px wide, on a fresh page: nothing cut off, overlapping or too small.
const lay = await (await browser.newContext({ viewport: { width: 1700, height: 1000 }, timezoneId: 'Africa/Cairo' })).newPage();
await lay.route(u => !/^http:\/\/127\.0\.0\.1:/.test(u.href), r => r.abort());
await lay.goto(`http://127.0.0.1:${port}/next/test.html`); await lay.waitForTimeout(1500);
await lay.click('#all'); await lay.waitForFunction(() => window.RESULT, null, { timeout: 8 * 60000 });
const layout = await lay.evaluate(() => window.RESULT); console.log('Layout:', layout);
await browser.close(); server.close();
const m = summary.match(/(\d+) of (\d+) pass/); process.exit(m && m[1] === m[2] && +m[2] > 0 && /^All \d+ screens pass/.test(layout) ? 0 : 1);
