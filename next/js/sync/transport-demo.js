// A stand-in for the account, kept in this browser (its own IndexedDB, 'l27v2-demo-server'), so the preview runs the
// real sync engine end to end: outbox, retries, repeats, conflicts and pulls. It follows the rules of l27_put on the
// server: a change is applied once (by op_id), and a change made on an older version is refused as a conflict.
// It can't reach any network, and it never holds real data.
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error); });
export async function demoServer(idb, name, { net = () => 'online', delay = 0, now = () => Date.now() } = {}) {
  const o = idb.open(name, 1);
  o.onupgradeneeded = () => { const db = o.result; db.createObjectStore('rows', { keyPath: 'k' }); db.createObjectStore('ops', { keyPath: 'op_id' }); db.createObjectStore('meta', { keyPath: 'k' }); };
  const db = await req(o);
  const check = () => { const n = net(); if (n === 'offline') throw new Error('No connection'); if (n === 'error') throw new Error('The account could not be reached'); };
  async function write(fn) {
    const t = db.transaction(['rows', 'ops', 'meta'], 'readwrite'), s = n => t.objectStore(n);
    const seq = ((await req(s('meta').get('seq')))?.v || 0) + 1;
    const out = await fn(s, seq); await done(t); return out;
  }
  async function put({ col, id, data, base_rev, op_id, delete: del }) {
    check(); if (delay) await new Promise(r => setTimeout(r, delay)); check();
    return write(async (s, seq) => {
      const k = col + '/' + id, cur = await req(s('rows').get(k));
      if (await req(s('ops').get(op_id))) return { status: 'duplicate', rev: cur?.rev ?? 0, data: cur?.data ?? null, deleted_at: cur?.deleted_at ?? null };
      if ((cur?.rev ?? 0) !== (base_rev ?? 0)) return { status: 'conflict', rev: cur?.rev ?? 0, data: cur?.data ?? null, deleted_at: cur?.deleted_at ?? null };
      const row = { k, col, id, data: del ? (cur?.data ?? data) : data, rev: (cur?.rev ?? 0) + 1, deleted_at: del ? new Date(now()).toISOString() : null, server_seq: seq, updated_at: now() };
      s('rows').put(row); s('ops').put({ op_id, k, at: now() }); s('meta').put({ k: 'seq', v: seq });
      return { status: 'ok', rev: row.rev, data: row.data, deleted_at: row.deleted_at };
    });
  }
  async function pull(since) { check(); const rows = await req(db.transaction(['rows']).objectStore('rows').getAll()); return rows.filter(r => r.server_seq > since).sort((a, b) => a.server_seq - b.server_seq); }
  /** Another device's change, made straight on the stand-in account (Design system uses it to show pulls and conflicts). */
  async function otherDevice(col, id, fn) {
    return write(async (s, seq) => { const k = col + '/' + id, cur = await req(s('rows').get(k)); const data = fn(JSON.parse(JSON.stringify(cur?.data ?? {})));
      s('rows').put({ k, col, id, data, rev: (cur?.rev ?? 0) + 1, deleted_at: null, server_seq: seq, updated_at: now() }); s('meta').put({ k: 'seq', v: seq }); return data; });
  }
  /** Start the stand-in account with records that are already in sync (used for the sample data, rev 1 each). */
  async function importRows(list) { return write(async (s, seq) => { for (const r of list) s('rows').put({ k: r.col + '/' + r.id, col: r.col, id: r.id, data: r.data, rev: 1, deleted_at: null, server_seq: seq++, updated_at: now() }); s('meta').put({ k: 'seq', v: seq }); }); }
  async function times() { const rows = await req(db.transaction(['rows']).objectStore('rows').getAll()); return new Map(rows.map(r => [r.k, r.updated_at])); }
  async function count() { return req(db.transaction(['rows']).objectStore('rows').count()); }
  function close() { db.close(); }
  return { put, pull, otherDevice, importRows, times, count, close };
}
