// Private trial: a copy of your own backup, on this device only, in its own storage. Made-up backup only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
globalThis.localStorage = (() => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })();
const st = await import('../../js/core/store.js'), tr = await import('../../js/flows/trial.js'), { seed } = await import('../../js/demo/seed.js');
const madeUp = () => { const d = seed(); d.settings.name = 'Made-up person'; d.tasks = { x1: { id: 'x1', title: 'Made-up trial task', area: 'mind', date: Object.keys(d.days).sort().at(-1) } }; return JSON.stringify({ saved: '2027-01-02T16:00:00Z', data: d }); };
const opts = idb => ({ idb, delay: 0, lock: f => f(), noChannel: true, noTimers: true });
test('a backup becomes the trial\u2019s only data, in its own storage, and the demo\u2019s storage is never opened', async () => {
  const idb = new IDBFactory(); const o = await tr.startFromBackup(madeUp(), opts(idb));
  assert.equal(o.ok, true); assert.equal(st.state().settings.name, 'Made-up person'); assert.deepEqual(Object.keys(st.state().tasks), ['x1']);
  const names = (await idb.databases()).map(d => d.name).sort(); assert.ok(names.length && names.every(n => n.startsWith('l27v2-trial')), names.join(','));
  await st.close();
});
test('reopening uses the same copy, and an empty trial never fills itself with sample data', async () => {
  const idb = new IDBFactory(); await tr.startFromBackup(madeUp(), opts(idb)); st.update(S => { S.tasks.x1.title = 'Changed in the trial'; }); await st.settle(); await st.close();
  await st.boot({ prefix: tr.PREFIX, noSeed: true, ...opts(idb) }); assert.equal(st.state().tasks.x1.title, 'Changed in the trial'); await st.close();
  await assert.rejects(st.boot({ prefix: tr.PREFIX, noSeed: true, ...opts(new IDBFactory()) }), /No copy loaded/);
});
test('not a V2 backup: refused before anything is stored', async () => {
  const idb = new IDBFactory(); const o = await tr.startFromBackup('{"hello":1}', opts(idb)); assert.equal(o.ok, false); assert.equal((await idb.databases()).length, 0);
});
test('Delete this copy removes every trial store from this browser', async () => {
  const idb = new IDBFactory(); await tr.startFromBackup(madeUp(), opts(idb)); await st.close();
  assert.ok(await tr.deleteTrial(idb) >= 2); assert.deepEqual((await idb.databases()).map(d => d.name), []); assert.equal(localStorage.getItem(tr.FLAG), null);
});
test('the trial page refuses every request to another site, and keeps same-site files working', async () => {
  const calls = []; const w = { location: { href: 'https://preview.example/next/?trial=1', origin: 'https://preview.example' }, fetch: async u => (calls.push(String(u)), { ok: true }) };
  tr.lockNetwork(w);
  await assert.rejects(w.fetch('https://made-up.supabase.co/rest/v1/x'), /sends nothing/); await assert.rejects(w.fetch('https://level27-ai.example.workers.dev/'), /sends nothing/);
  await w.fetch('./sw.js'); assert.deepEqual(calls, ['./sw.js']);
});
test('the app wires it: own start page, a visible banner, no cloud AI, and it needs ?trial=1', () => {
  const main = readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8'), intel = readFileSync(new URL('../../js/screens/intel.js', import.meta.url), 'utf8');
  assert.match(main, /isTrial\(\) \? new Promise\(r => startTrial/); assert.match(main, /if \(isTrial\(\)\) top \+= trialBanner\(\)/);
  assert.match(intel, /!new URLSearchParams\(window\.location\?\.search \|\| ''\)\.has\('trial'\)/);
  assert.equal(tr.isTrial({ search: '' }), false); assert.equal(tr.isTrial({ search: '?trial=1' }), true);
});
