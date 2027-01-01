// Level 27 V2 sync engine. It keeps every record on the device (IndexedDB), queues each change in an outbox that
// survives closing the app, and sends changes one at a time through l27_put, which applies each change once and
// reports a conflict instead of overwriting. It knows nothing about screens; the app gives it a transport.
//
// transport.put({col, id, data, base_rev, op_id, delete}) -> {status: 'ok'|'duplicate'|'conflict', rev, data, deleted_at}
// transport.pull(sinceSeq) -> [{col, id, data, rev, deleted_at, server_seq}]   (rows changed after sinceSeq)
// A transport throws on a network failure; the change then stays in the outbox and is sent again later.

const STORES = ['records', 'outbox', 'conflicts', 'meta'];
const key = (col, id) => col + '/' + id;
export const backoff = n => Math.min(300000, 2000 * 2 ** Math.max(0, n)); // 2 s, 4 s, 8 s ... up to 5 minutes

function req(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
function done(tx) { return new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error); }); }

export async function openStore(idb, name) {
  const r = idb.open(name, 1);
  r.onupgradeneeded = () => {
    const db = r.result;
    db.createObjectStore('records', { keyPath: 'k' });
    db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    db.createObjectStore('conflicts', { keyPath: 'op_id' });
    db.createObjectStore('meta', { keyPath: 'k' });
  };
  return req(r);
}

/** Three-way merge by top-level field. A field changed on one side only takes that side. A field changed on both
 *  sides: lists whose items carry an id ('id' or 't') are combined; anything else keeps the server value, and the
 *  caller keeps the device value as a conflict for review. Returns {data, clash: [fields]}. */
export function merge(base, local, server) {
  base = base || {}; local = local || {}; server = server || {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = {}; const clash = [];
  for (const f of new Set([...Object.keys(local), ...Object.keys(server), ...Object.keys(base)])) {
    const b = base[f], l = local[f], s = server[f];
    if (same(l, s)) { if (l !== undefined) out[f] = l; continue; }
    if (same(l, b)) { if (s !== undefined) out[f] = s; continue; }
    if (same(s, b)) { if (l !== undefined) out[f] = l; continue; }
    const idOf = x => x && typeof x === 'object' ? (x.id ?? x.t) : undefined;
    if (Array.isArray(l) && Array.isArray(s) && [...l, ...s].every(x => idOf(x) !== undefined)) {
      const bm = new Map((Array.isArray(b) ? b : []).map(x=>[idOf(x),x])), lm = new Map(l.map(x=>[idOf(x),x])), sm = new Map(s.map(x=>[idOf(x),x]));
      const items=[]; let conflict=false;
      for (const id of new Set([...sm.keys(),...lm.keys(),...bm.keys()])) {
        const bb=bm.get(id),ll=lm.get(id),ss=sm.get(id); let val;
        if(same(ll,ss)) val=ll;
        else if(same(ll,bb)) val=ss;
        else if(same(ss,bb)) val=ll;
        else {val=ss; conflict=true;}
        if(val!==undefined) items.push(val);
      }
      out[f]=items; if(conflict) clash.push(f); continue;
    }
    if (s !== undefined) out[f] = s; clash.push(f);
  }
  return { data: out, clash };
}

export function createSync({ db, transport, lock = (fn) => fn(), now = () => Date.now(), onEvent = () => {}, overlap = 0 }) {
  let sending = null, tries = 0, timer = null, stopped = false;
  const tx = (names, mode = 'readonly') => db.transaction(names, mode);

  async function get(store, k) { return req(tx([store]).objectStore(store).get(k)); }
  async function all(store) { return req(tx([store]).objectStore(store).getAll()); }

  /** The device's copy of a record, or undefined. Deleted records come back with deleted: true. */
  async function read(col, id) { const r = await get('records', key(col, id)); return r && { data: r.data, rev: r.rev, deleted: !!r.deleted, pending: !!r.pending }; }
  async function list(col) { return (await all('records')).filter(r => r.col === col && !r.deleted).map(r => ({ id: r.id, data: r.data, rev: r.rev })); }

  /** Save a change. It's kept on the device and in the outbox in one step, before anything is sent. */
  async function put(col, id, data, { remove = false } = {}) {
    const t = tx(['records', 'outbox'], 'readwrite');
    const rs = t.objectStore('records');
    const cur = await req(rs.get(key(col, id)));
    const rec = { k: key(col, id), col, id, data: remove ? (cur?.data ?? data) : data, rev: cur?.rev ?? 0,
      base: cur ? cur.base : null, deleted: remove, pending: true };
    rs.put(rec);
    t.objectStore('outbox').add({ op_id: crypto.randomUUID(), col, id, data: rec.data, remove, created: now(), sent_base: null });
    await done(t);
    onEvent({ type: 'queued', col, id });
    kick();
  }

  async function pending() { return all('outbox'); }
  async function conflicts() { return all('conflicts'); }
  /** A conflict has been looked at: remove it from the review list. The records themselves are not touched. */
  async function resolve(op_id) { const t = tx(['conflicts'], 'readwrite'); t.objectStore('conflicts').delete(op_id); await done(t); }

  async function applyServer(col, id, data, rev, deleted_at, op) {
    const t = tx(['records', 'outbox'], 'readwrite');
    const rs = t.objectStore('records');
    const left = (await req(t.objectStore('outbox').getAll())).filter(o => o.col === col && o.id === id && (!op || o.seq !== op.seq));
    const cur = await req(rs.get(key(col, id)));
    // While later changes to this record still wait in the outbox, the device keeps showing them.
    const show = left.length ? cur.data : data;
    rs.put({ k: key(col, id), col, id, data: show, rev, base: data, deleted: left.length ? cur.deleted : !!deleted_at, pending: left.length > 0 });
    if (op) t.objectStore('outbox').delete(op.seq);
    await done(t);
  }

  /** Send waiting changes, oldest first, one at a time. Returns when the outbox is empty or the network fails. */
  function flush() {
    if (stopped) return Promise.resolve();
    if (!sending) sending = run().finally(() => { sending = null; });
    return sending;
  }
  async function run() {
    {
      await lock(async () => {
        for (;;) {
          const first = (await req(tx(['outbox']).objectStore('outbox').openCursor()));
          if (!first) break;
          const op = first.value;
          const rec = await get('records', key(op.col, op.id));
          // The version this change was made on is fixed the first time it's sent, so a repeat is recognised.
          if (op.sent_base == null) {
            op.sent_base = rec?.rev ?? 0; op.base_data = rec?.base ?? null;
            const t = tx(['outbox'], 'readwrite'); t.objectStore('outbox').put(op); await done(t);
          }
          let res;
          try { res = await transport.put({ col: op.col, id: op.id, data: op.data, base_rev: op.sent_base, op_id: op.op_id, delete: op.remove }); }
          catch (e) { tries++; onEvent({ type: 'offline', error: String(e?.message || e), retryIn: backoff(tries - 1) }); schedule(backoff(tries - 1)); return; }
          tries = 0; res = { ...res, rev: res.rev == null ? null : Number(res.rev) };
          if (res.status === 'ok' || res.status === 'duplicate') {
            await applyServer(op.col, op.id, res.data, res.rev, res.deleted_at, op);
            onEvent({ type: res.status === 'ok' ? 'saved' : 'repeat-ignored', col: op.col, id: op.id, rev: res.rev });
            continue;
          }
          // Conflict: someone else saved a newer version. Nothing was overwritten on the server.
          const m = merge(op.base_data, op.data, res.data);
          if (res.deleted_at || op.remove) { if (!m.clash.includes('__deleted__')) m.clash.push('__deleted__'); }
          const t = tx(['outbox', 'conflicts', 'records'], 'readwrite');
          if (m.clash.length) t.objectStore('conflicts').put({ op_id: op.op_id, col: op.col, id: op.id, device: op.data, server: res.data, server_rev: res.rev, fields: m.clash, at: now() });
          t.objectStore('outbox').delete(op.seq);
          const later = (await req(t.objectStore('outbox').getAll())).filter(o => o.col === op.col && o.id === op.id);
          const rs = t.objectStore('records');
          if (res.deleted_at || op.remove) {
            for (const o of later) { t.objectStore('conflicts').put({op_id:o.op_id,col:o.col,id:o.id,device:o.data,server:res.data,server_rev:res.rev,fields:['__deleted__'],at:now()});t.objectStore('outbox').delete(o.seq); }
            rs.put({k:key(op.col,op.id),col:op.col,id:op.id,data:res.data,rev:res.rev??0,base:res.data,deleted:!!res.deleted_at,pending:false});
            await done(t);onEvent({type:'conflict',col:op.col,id:op.id,fields:m.clash});continue;
          }
          rs.put({ k: key(op.col, op.id), col: op.col, id: op.id, data: m.data, rev: res.rev ?? 0, base: res.data, deleted: false, pending: true });
          // The merged version goes out as a new change on top of the server's version, ahead of later changes.
          if (!later.length) t.objectStore('outbox').add({ op_id: crypto.randomUUID(), col: op.col, id: op.id, data: m.data, remove: false, created: now(), sent_base: null, merged_from: op.op_id });
          else for (const o of later) { const mm = merge(op.data, o.data, m.data); o.data = mm.data; t.objectStore('outbox').put(o); }
          await done(t);
          onEvent({ type: 'conflict', col: op.col, id: op.id, fields: m.clash });
        }
      });
    }
  }

  /** Fetch what other devices changed since the last pull, and show it unless a change of this device waits. */
  async function pull() {
    const m = await get('meta', 'last_seq'); const since = Math.max(0, (m?.v ?? 0) - overlap);
    let rows; try { rows = await transport.pull(since); } catch (e) { onEvent({ type: 'offline', error: String(e?.message || e) }); return 0; }
    let top = m?.v ?? 0, n = 0;
    for (const r of rows) {
      top = Math.max(top, r.server_seq);
      const cur = await get('records', key(r.col, r.id));
      r.rev = Number(r.rev); r.server_seq = Number(r.server_seq);
      if (cur && cur.rev >= r.rev) continue;
      if (cur?.pending) continue; // the outbox sends first; a conflict, if any, is handled there
      const t = tx(['records'], 'readwrite');
      t.objectStore('records').put({ k: key(r.col, r.id), col: r.col, id: r.id, data: r.data, rev: r.rev, base: r.data, deleted: !!r.deleted_at, pending: false });
      await done(t); n++;
    }
    const t = tx(['meta'], 'readwrite'); t.objectStore('meta').put({ k: 'last_seq', v: top }); await done(t);
    onEvent({ type: n ? 'pulled' : 'pull-ok', count: n });
    return n;
  }

  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = null; flush(); }, ms); }
  function kick() { if (!stopped) Promise.resolve().then(flush); }
  function stop() { stopped = true; clearTimeout(timer); }

  return { put, read, list, pending, conflicts, resolve, flush, pull, stop, remove: (col, id) => put(col, id, null, { remove: true }) };
}

/** One tab sends at a time: the browser's lock for this account, where the browser has one. */
export const browserLock = name => fn => (globalThis.navigator?.locks ? navigator.locks.request(name, fn) : fn());
export { STORES };
