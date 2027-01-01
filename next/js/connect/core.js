// V4 Connected Ecosystem: the connector foundation. Every outside source (calendar, statement file, health data) is a
// connector with the same shape, so any one can be replaced or switched off without touching the rest. Nothing here
// talks to a real service: the only connectors in this build are synthetic ones with made-up data.
//
// Types (from the V4 spec)
//   Connection   {id, connector, status: 'off'|'connected'|'error'|'revoked', scopes[], connectedAt, lastSync, lastError, pending}
//   SyncCursor   {connection, value, at}              where the next incremental sync starts
//   ExternalRecord {key, connection, externalId, kind, data, hash, firstSeen, lastSeen, deleted}
//   SyncRun      {id, connection, at, mode: 'full'|'incremental', added, changed, removed, errors[], ms}
//   ImportBatch  see js/import/engine.js
//
// Connector interface: {id, name, kind, readOnly, scopes[], connect(ctx), authorize(ctx, grant), sync(ctx, cursor),
//   readChanges(ctx, cursor) -> {changes: [{externalId, kind, data, deleted}], cursor}, disconnect(ctx), status(ctx)}

/** Feature flags. Every connector starts off; the account build keeps them all off whatever is stored. */
export const FLAGS = { connections: false, calendar: false, statements: false, health: false, backup: false, gmail: false };
export function flagsFor(mode, stored = {}) { return mode === 'account' ? { ...FLAGS } : { ...FLAGS, ...stored, gmail: false }; }

const hashOf = x => { const s = JSON.stringify(x ?? null); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export const recordKey = (connection, externalId) => connection + ':' + externalId;

/** Retry with backoff: tries up to `tries` times, waiting base, 2×base, 4×base… Only errors marked retryable are retried. */
export async function withRetry(fn, { tries = 4, base = 500, sleep = ms => new Promise(r => setTimeout(r, ms)), onRetry = () => {} } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(i); } catch (e) { last = e; if (!e.retryable || i === tries - 1) throw e; onRetry(i + 1, e); await sleep(base * 2 ** i); }
  }
  throw last;
}

/**
 * A hub that holds connections and their external records. `store` is the app state slice {connections, cursors,
 * external, runs}; it is plain data, so it saves and syncs like any other record. One connector failing never stops
 * another: each sync is caught and recorded on its own connection.
 */
export function createHub(store, connectors, { now = () => Date.now(), flags = FLAGS } = {}) {
  store.connections ||= {}; store.cursors ||= {}; store.external ||= {}; store.runs ||= [];
  const get = id => connectors.find(c => c.id === id);
  const conn = id => store.connections[id];
  function allowed(id) { const c = get(id); return !!c && !!flags[c.flag || c.kind]; }
  async function connect(id, grant) {
    const c = get(id); if (!c) throw new Error('Unknown connector.'); if (!allowed(id)) throw new Error(`${c.name} is switched off.`);
    const granted = await c.authorize({ now }, grant);
    if (!granted.ok) { store.connections[id] = { id, connector: id, status: 'off', scopes: [], lastError: granted.why || 'Permission not given.' }; return store.connections[id]; }
    store.connections[id] = { id, connector: id, status: 'connected', scopes: granted.scopes, connectedAt: now(), lastSync: null, lastError: null, pending: 0 };
    return store.connections[id];
  }
  async function sync(id, { full = false } = {}) {
    const c = get(id), k = conn(id), t0 = now();
    if (!c || !k || k.status !== 'connected') throw new Error('Not connected.');
    const run = { id: id + '@' + t0, connection: id, at: t0, mode: full || !store.cursors[id] ? 'full' : 'incremental', added: 0, changed: 0, removed: 0, errors: [] };
    try {
      const cursor = run.mode === 'full' ? null : store.cursors[id]?.value;
      const { changes, cursor: next } = await withRetry(() => c.readChanges({ now, scopes: k.scopes }, cursor), { base: 1, sleep: async () => {} });
      for (const ch of changes) {
        const key = recordKey(id, ch.externalId), old = store.external[key], h = hashOf(ch.data);
        if (ch.deleted) { if (old && !old.deleted) { old.deleted = true; old.lastSeen = t0; run.removed++; } continue; }
        if (!old) { store.external[key] = { key, connection: id, externalId: ch.externalId, kind: ch.kind, data: ch.data, hash: h, firstSeen: t0, lastSeen: t0, deleted: false }; run.added++; }
        else if (old.hash !== h || old.deleted) { Object.assign(old, { data: ch.data, hash: h, lastSeen: t0, deleted: false }); run.changed++; }
        else old.lastSeen = t0;
      }
      store.cursors[id] = { connection: id, value: next, at: t0 };
      Object.assign(k, { lastSync: t0, lastError: null, status: 'connected' });
    } catch (e) {
      run.errors.push(String(e.message || e).slice(0, 200));
      if (e.code === 'revoked') Object.assign(k, { status: 'revoked', lastError: 'Access was taken back. Connect again to continue.' });
      else Object.assign(k, { status: 'error', lastError: String(e.message || e).slice(0, 200) });
    }
    run.ms = now() - t0; store.runs.unshift(run); store.runs.length = Math.min(store.runs.length, 50);
    return run;
  }
  /** Stop the connection. Records already brought in stay (marked with their source) unless you ask to remove them. */
  async function disconnect(id, { removeRecords = false } = {}) {
    const c = get(id); await c?.disconnect?.({ now });
    if (store.connections[id]) Object.assign(store.connections[id], { status: 'off', scopes: [], lastError: null });
    delete store.cursors[id];
    if (removeRecords) for (const [key, r] of Object.entries(store.external)) if (r.connection === id) delete store.external[key];
  }
  async function syncAll() { const out = []; for (const id of Object.keys(store.connections)) if (conn(id).status === 'connected') out.push(await sync(id)); return out; }
  const records = id => Object.values(store.external).filter(r => r.connection === id && !r.deleted);
  return { connect, sync, syncAll, disconnect, records, status: id => conn(id) || { id, status: 'off' }, allowed, connectors };
}
