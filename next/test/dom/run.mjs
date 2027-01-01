// Headless run of the browser interaction tests (js/selftest.js) in jsdom with a fake IndexedDB.
// It lets branch code be tested without a real browser. Layout (sizes, overlap, contrast) can't be
// measured here: jsdom does no layout. Tests that need a real page reload are reported as not run.
// Usage: node test/dom/run.mjs   (needs jsdom and fake-indexeddb: NODE_PATH or a local node_modules)
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..');
const req = createRequire(process.env.L27_TEST_DEPS ? join(process.env.L27_TEST_DEPS, 'x.js') : import.meta.url);
const { JSDOM, VirtualConsole } = req('jsdom'); const { IDBFactory, IDBKeyRange } = req('fake-indexeddb');
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
let reloads = 0; const vc = new VirtualConsole(); vc.on('jsdomError', e => { if (/navigation/i.test(e.message)) reloads++; else console.log('page error:', e.message.slice(0, 200)); }); vc.on('error', e => console.log('console.error:', String(e).slice(0, 200)));
const dom = new JSDOM(html, { virtualConsole: vc, url: 'https://level27.test/next/index.html#/today', pretendToBeVisual: true });
const w = dom.window;
w.indexedDB = new IDBFactory(); w.IDBKeyRange = IDBKeyRange; w.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
w.HTMLElement.prototype.scrollIntoView ||= function () {}; w.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); };
w.HTMLDialogElement && (w.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; });
for (const k of ['window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'indexedDB', 'IDBKeyRange', 'HTMLElement', 'Event', 'CustomEvent', 'KeyboardEvent', 'matchMedia', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'FormData', 'Node', 'history', 'innerWidth', 'innerHeight', 'Blob', 'File', 'FileReader', 'URL', 'DOMParser', 'MutationObserver', 'screen'])
  if (w[k] !== undefined) try { globalThis[k] = typeof w[k] === 'function' && /^[a-z]/.test(k) ? w[k].bind(w) : w[k]; } catch { Object.defineProperty(globalThis, k, { value: w[k], configurable: true }); }
globalThis.requestAnimationFrame ||= f => setTimeout(f, 16);
// jsdom has no form.fieldName shortcut (named properties), which the app uses: add one per field name found in the code.
const names = new Set(); for (const f of req('node:fs').readdirSync(join(root, 'js'), { recursive: true })) if (f.endsWith('.js')) for (const m of readFileSync(join(root, 'js', f), 'utf8').matchAll(/name="([a-zA-Z_][\w-]*)"/g)) names.add(m[1]);
for (const n of names) if (!(n in w.HTMLFormElement.prototype)) Object.defineProperty(w.HTMLFormElement.prototype, n, { configurable: true, get() { return this.elements.namedItem(n) ?? undefined; } });
let uncaught = 0; process.on('uncaughtException', e => { uncaught++; console.log('uncaught:', String(e.message).slice(0, 160)); });
await import(pathToFileURL(join(root, 'js/main.js')).href);
const { runInteractionTests } = await import(pathToFileURL(join(root, 'js/selftest.js')).href);
const rs = await Promise.race([runInteractionTests({ contentWindow: w }, () => {}), new Promise(r => setTimeout(() => r(null), 600000))]);
if (!rs) { console.log('timed out'); process.exit(2); }
for (const [p, n] of rs) console.log(p ? 'ok  ' : 'FAIL', n);
const f = rs.filter(r => !r[0]).length; console.log(`\n${rs.length - f} of ${rs.length} passed headless (${reloads} page reloads were asked for and could not happen here; ${uncaught} uncaught errors)`);
process.exit(0);
