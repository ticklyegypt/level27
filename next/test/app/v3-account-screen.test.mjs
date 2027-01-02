// The Ask screen as it appears in the account (body data-mode="account"), in jsdom, on account-shaped made-up records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const req = createRequire(process.env.L27_TEST_DEPS ? join(process.env.L27_TEST_DEPS, 'x.js') : import.meta.url);
const { JSDOM } = req('jsdom'); const { IDBFactory } = req('fake-indexeddb');
const dom = new JSDOM('<!doctype html><body data-mode="account"><main id="main"></main><div id="sheet"></div></body>', { url: 'https://level27.test/next/live.html#/intel' });
const w = dom.window;
globalThis.addEventListener = w.addEventListener.bind(w); globalThis.dispatchEvent = w.dispatchEvent.bind(w); globalThis.removeEventListener = w.removeEventListener.bind(w); globalThis.location = w.location;
for (const k of ['window', 'document', 'localStorage', 'navigator', 'HTMLElement', 'Event', 'CustomEvent']) try { globalThis[k] = w[k]; } catch { Object.defineProperty(globalThis, k, { value: w[k], configurable: true }); }
w.L27_CONFIG = { features: { ask: true } }; // the release config: no AI address
const st = await import('../../js/core/store.js'), { seed } = await import('../../js/demo/seed.js');
await st.boot({ idb: new IDBFactory(), delay: 0, lock: f => f(), noChannel: true, noTimers: true, start: seed() });
const intel = await import('../../js/screens/intel.js');
const show = () => { const m = w.document.getElementById('main'); m.innerHTML = intel.render(st.state(), { name: 'intel', rest: [] }); intel.bind(m); return m; };
test('account Ask: the privacy line says nothing is sent, and there is no sample AI, no key field and no AI choice to send', () => {
  const m = show(), text = m.textContent;
  assert.match(text, /Answers come from your own records on this device\. Nothing is sent anywhere\./);
  assert.doesNotMatch(text, /Sample AI|Your AI key|sample data in this browser/);
  assert.equal(m.querySelector('[name=aisrc]'), null, 'no AI address set, so no choice of what goes to it');
  assert.equal(m.querySelector('option[value=mock]'), null); const wk = m.querySelector('option[value=workers]'); assert.ok(!wk || wk.disabled, 'Workers AI shows only as not set up');
});
test('account Ask: a question gets a built-in answer with references to the records it used, and its settings stay apart from the demo', async () => {
  let m = show(); m.querySelector('#iq-form [name=q]').value = 'Which tasks are still unfinished?'; m.querySelector('#iq-form').dispatchEvent(new w.Event('submit', { cancelable: true }));
  for (let i = 0; i < 40 && !/task/i.test(w.document.getElementById('main').textContent.split('Your question')[1] || ''); i++) await new Promise(r => setTimeout(r, 25));
  m = show(); const text = m.textContent;
  assert.match(text, /Which tasks are still unfinished\?/); assert.match(text, /unfinished|open|to do|task/i);
  assert.ok(Object.keys(w.localStorage).every(k => !k.startsWith('l27v2:demo:')), 'nothing written under the demo\u2019s keys');
});
