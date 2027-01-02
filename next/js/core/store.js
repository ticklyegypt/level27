import { pinClock } from './time.js';
// The preview's data store, on the V2 sync engine.
// Every record is kept in this browser's IndexedDB ('l27v2-demo') and every change goes through the engine's outbox,
// so it survives closing the app, is sent once, and a change made on two devices is merged or kept for review.
// The account on the other side is a stand-in in this browser ('l27v2-demo-server'): the preview still can't reach any
// server, holds sample data only, and never reads the live app's data or keys.
import { seed } from '../demo/seed.js';
import { openStore, createSync, browserLock } from '../sync/engine.js';
import { demoServer } from '../sync/transport-demo.js';
import { toRecords, fromRecords, diff, snapshot, COLS, MAPS, keyOf } from './records.js';
import { parseBackup, compare, selection } from './restore.js';
const OLD_KEY = 'l27v2:demo', NET_KEY = 'l27v2:demo-net';
let S = null, snap = new Map(), eng = null, srv = null, db = null, I = null, prefix = 'l27v2-demo', chain = Promise.resolve(), bc = null, pullTimer = null, opts = {};
const subs = new Set();
export const sync = { state: 'saved', queued: 0, net: 'online', lastSaved: Date.now(), error: null, conflict: null, conflicts: 0, ready: false };
export const view = { loading: true, failed: false };
export const isLive = () => !!opts.transport;
const ls = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const clone = x => JSON.parse(JSON.stringify(x));

// Older preview copies kept a goal's total in goal.saved and this month's deposits in months[mk].toGoals.
// They are moved into the goal's ledger once: the monthly deposits become transfers, the rest becomes the opening amount.
export function migrateGoals(o) {
  for (const [id, g] of Object.entries(o.goals || {})) {
    if (g.moves && g.opening != null) continue;
    const moves = Array.isArray(g.moves) ? g.moves : [];
    let fromMonths = 0;
    for (const [mk, m] of Object.entries(o.months || {})) { const v = +(m.toGoals?.[id] || 0); if (v) { moves.push({ id: `old-${mk}-${id}`, date: `${mk}-01`, t: 0, a: v, note: 'Moved from the old goal total' }); fromMonths += v; } }
    g.opening = Math.max(0, Math.round((+g.saved || 0) - fromMonths)); g.moves = moves; delete g.saved;
  }
  for (const m of Object.values(o.months || {})) delete m.toGoals;
  return o;
}
function oldPreviewData() { try { const o = JSON.parse(ls()?.getItem(OLD_KEY) || 'null'); if (o && o.schema === 2) return migrateGoals(o); } catch { /* start fresh */ } return null; }

async function allRecords() { const out = []; for (const col of COLS) for (const r of await eng.list(col)) out.push({ col, id: r.id, data: r.data }); return out; }
async function counts() {
  if (!eng) return;
  sync.queued = (await eng.pending()).length; sync.conflicts = (await eng.conflicts()).length;
  sync.state = sync.net === 'offline' ? 'offline' : sync.net === 'error' ? 'error' : !sync.queued ? 'saved' : 'saving';
  if (sync.state === 'saved') sync.error = null;
}
let emitT = null;
const emit = () => { clearTimeout(emitT); emitT = setTimeout(() => subs.forEach(f => f()), 0); };
const label = (col, id) => col === 'days' ? `The day ${id}` : col === 'tasks' ? `Task "${S?.tasks?.[id]?.title || id}"` : col === 'settings' ? 'Settings' : `${col} ${id}`;

let reloading = false, again = false;
function reload() {
  chain = chain.then(async () => {
    reloading = true;
    do { again = false; S = fromRecords(await allRecords()); snap = snapshot(S); } while (again);
    reloading = false; await counts(); emit();
  }).catch(fail);
  return chain;
}
function fail(e) { sync.state = 'error'; sync.error = 'This browser could not save the change: ' + (e?.message || e); emit(); }
function onEvent(e) {
  if (e.type === 'saved' || e.type === 'repeat-ignored') sync.lastSaved = Date.now();
  if (e.type === 'offline') { sync.error = e.error; if (isLive()) sync.net = globalThis.navigator?.onLine === false ? 'offline' : 'error'; }
  if (isLive() && (e.type === 'saved' || e.type === 'pulled' || e.type === 'pull-ok')) sync.net = 'online';
  if (e.type === 'conflict') { sync.conflict = { what: label(e.col, e.id), fields: e.fields, note: e.fields.length ? `The account's version of ${e.fields.join(', ')} is showing. This device's version is kept so you can pick.` : 'Both changes were combined. Nothing was lost.' }; reload(); }
  if (e.type === 'pulled') reload();
  counts().then(emit, () => {});
}

/** Open the store. Resolves once the data is ready; until then the app shows its loading state. */
export async function boot(o = {}) {
  opts = o; I = o.idb || globalThis.indexedDB; prefix = o.prefix || 'l27v2-demo';
  sync.net = o.transport ? (globalThis.navigator?.onLine === false ? 'offline' : 'online') : o.net || ls()?.getItem(NET_KEY) || 'online';
  srv = o.transport || await demoServer(I, prefix + '-server', { net: () => sync.net, delay: o.delay ?? 250 });
  db = await openStore(I, prefix);
  eng = createSync({ db, transport: srv, lock: o.lock || browserLock(prefix), overlap: o.transport ? 1000 : 0, onEvent });
  let list = await allRecords();
  if (o.transport && sync.net === 'online') { await eng.flush(); await eng.pull(); list = await allRecords(); }
  if (o.transport && !list.length) throw new Error('No account records available. Reconnect and sign in again; no sample data has been imported.');
  if (!o.transport && !list.length) {
    // A private trial (noSeed) never starts from sample data: it starts only from the copy you picked.
    const start = o.start || (o.noSeed ? null : oldPreviewData() || seed());
    if (!start) throw new Error('No copy loaded yet.');
    const net = sync.net; sync.net = 'online';
    await srv.importRows([...toRecords(start).values()]); await eng.pull(); sync.net = net;
    list = await allRecords();
  }
  S = fromRecords(list); snap = snapshot(S); await counts(); view.loading = false; sync.ready = true;
  if (typeof BroadcastChannel !== 'undefined' && !o.noChannel) { bc = new BroadcastChannel(prefix); bc.onmessage = () => reload(); }
  if (!o.noTimers) { clearInterval(pullTimer); pullTimer = setInterval(() => { if (sync.net === 'online' || (isLive() && globalThis.navigator?.onLine !== false)) chain = chain.then(async () => { await eng?.flush(); await eng?.pull(); }).catch(fail); }, 30000); }
  if (sync.net === 'online') chain = chain.then(() => eng.flush()).then(() => eng.pull()).then(counts).catch(fail);
  emit(); return S;
}
export function state() { if (!S) throw new Error('The store is not open yet'); return S; }
export const ready = () => !!S;
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn); };

/** Change the data. The change shows at once, is kept on this device in the same moment, and is then sent. */
export function update(fn) {
  fn(state()); if (reloading) again = true;
  const d = diff(snap, S); snap = d.next;
  if (d.puts.length || d.removes.length) {
    sync.state = sync.net === 'online' ? 'saving' : sync.net;
    chain = chain.then(async () => {
      for (const p of d.puts) await eng.put(p.col, p.id, clone(p.data));
      for (const r of d.removes) await eng.remove(r.col, r.id);
      bc?.postMessage('changed'); await counts(); emit();
      await eng.flush(); await counts();
    }).catch(fail);
  }
  emit(); return chain;
}
/** Wait until every change made so far is kept on this device (and, when online, sent). */
export const settle = async () => { let c; do { c = chain; await c; if (eng) await eng.flush(); } while (c !== chain); await counts(); };

export function setNet(net) {
  sync.net = net; if (!isLive()) ls()?.setItem(NET_KEY, net);
  chain = chain.then(async () => { await counts(); emit(); if (net === 'online') { await eng.flush(); await eng.pull(); await counts(); } }).catch(fail);
  emit(); return chain;
}
/** Another device changes today's record on the stand-in account; this device then pulls it (or keeps it waiting if offline). */
export async function otherDeviceChange(col, id, fn) { await srv.otherDevice(col, id, fn); if (sync.net === 'online') { chain = chain.then(() => eng.pull()).catch(fail); await settle(); } await counts(); emit(); }
/** A real two-device edit: the other device saves first, this device saves the same record from the older version. */
export async function makeConflict(T) {
  await settle(); await srv.otherDevice('days', T, d => { d.water = (d.water || 0) + 2; d.spends = [...(d.spends || []), { id: 'other-' + Date.now().toString(36), a: 45, n: 'Coffee (other device)', c: 'food', t: Date.now() }]; return d; });
  return update(st => { const d = st.days[T] ||= { date: T, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; d.water = (d.water || 0) + 1; });
}
export async function conflictList() { return eng.conflicts(); }
/** Keep one side of a conflict. 'device' puts this device's values of the clashing fields back on top; 'account' keeps what shows. */
export async function resolveConflict(op_id, keep) {
  const c = (await eng.conflicts()).find(x => x.op_id === op_id); if (!c) return;
  if (keep === 'device' && c.fields.includes('__deleted__')) throw new Error('This record was deleted or changed on another device. Keep the account version, or use the backup restore to recover it explicitly.');
  if (keep === 'device') update(st => { const tgt = c.col === 'settings' ? st.settings : st[c.col]?.[c.id]; if (tgt) for (const f of c.fields) tgt[f] = clone(c.device[f]); });
  await eng.resolve(op_id); await chain; await counts(); if (!sync.conflicts) sync.conflict = null; emit();
}
export function clearConflict() { sync.conflict = null; emit(); }
export function setView(patch) { Object.assign(view, patch); emit(); }
export const pending = () => eng.pending();

export function exportDemo() { const data=clone(state()); if (isLive()) delete data.settings.pin; return JSON.stringify({ app: 'Level 27', kind: isLive() ? 'account backup' : 'demo backup', version: 2, saved: new Date().toISOString(), data }, null, 1); }
/** When each record last changed here: the account's time, or now for a change that is still waiting to be sent. */
async function recordTimes() { const t = await srv.times(); for (const o of await eng.pending()) t.set(keyOf(o.col, o.id), Math.max(t.get(keyOf(o.col, o.id)) || 0, o.created)); return t; }
export async function restorePreview(text) { const b = parseBackup(text); if (!b.ok) return b; return { ...b, rows: compare(b.data, state(), await recordTimes(), b.saved) }; }
/** Put back only the picked records. A fresh copy of everything is kept first, so the restore itself can be undone. */
export async function restoreSelected(b, rows, picked, allowNewer) {
  await settle(); if(isLive() && (sync.net !== 'online' || sync.queued)) throw new Error('Sync your account before restoring.'); const copy = exportDemo(); const copyId = await keepCopy('Before restore', copy);
  const fresh = compare(b.data, state(), await recordTimes(), b.saved); // checked again at the moment of writing
  const { records, skipped } = selection(fresh, b.data, picked, allowNewer);
  update(st => { for (const r of records) { const v = clone(r.data); if (MAPS.includes(r.col)) (st[r.col] ||= {})[r.id] = v; else if (r.col === 'settings') st.settings = isLive() ? {...v,pin:st.settings.pin,pinLock:st.settings.pinLock} : v; else st[r.id] = v.v; } });
  await settle(); return { restored: records.length, skipped, copyId, copy };
}

// Copies kept in this browser before a restore ('l27v2-demo-copies'). The 10 newest are kept.
async function copiesDb() { const r = I.open(prefix + '-copies', 1); r.onupgradeneeded = () => r.result.createObjectStore('c', { keyPath: 'id', autoIncrement: true }); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
const rq = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function keepCopy(kind, text) { const d = await copiesDb(); const s = d.transaction('c', 'readwrite').objectStore('c'); const id = await rq(s.add({ kind, at: Date.now(), text }));
  const all = await rq(d.transaction('c').objectStore('c').getAll()); for (const x of all.slice(0, Math.max(0, all.length - 10))) await rq(d.transaction('c', 'readwrite').objectStore('c').delete(x.id)); d.close(); return id; }
export async function copies() { const d = await copiesDb(); const all = await rq(d.transaction('c').objectStore('c').getAll()); d.close(); return all.reverse(); }

/** Start the demo again: every preview database is emptied and the sample data comes back. */
export async function resetDemo() {
  if (isLive()) throw new Error('Demo reset is disabled for account data.');
  await chain.catch(() => {}); eng?.stop(); eng = null; db?.close(); srv?.close?.(); bc?.close(); clearInterval(pullTimer);
  for (const n of [prefix, prefix + '-server']) await new Promise(r => { const q = I.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  ls()?.removeItem(OLD_KEY); S = null; chain = Promise.resolve(); sync.conflict = null;
  // Screens that keep sample state of their own (previews of later versions) keep it under this prefix, so a reset clears it too.
  try { const l = ls(); if (l) for (const k of Object.keys(l)) if (k.startsWith(OLD_KEY + ':')) l.removeItem(k); } catch { /* storage off */ }
  try { globalThis.dispatchEvent?.(new Event('l27-demo-reset')); } catch { /* no events here */ }
  await boot({ ...opts, start: undefined });
}
// For the layout test page: the same preview, demo data only.
export const testHooks = () => ({ pinClock, sync, setNet, settle, pending, exportDemo, restorePreview, restoreSelected, makeConflict, conflictList, reset: resetDemo, otherDeviceChange, ready, data: () => clone(state()) });
/** Close the store (used by the tests to act out closing and reopening the app). */
export async function close() { await chain.catch(() => {}); await settle().catch(() => {}); eng?.stop(); eng = null; db?.close(); srv?.close?.(); bc?.close(); clearInterval(pullTimer); S = null; chain = Promise.resolve(); sync.conflict = null; sync.ready = false; }
