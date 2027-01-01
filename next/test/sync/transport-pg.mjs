// Test transport: speaks to the stand-in Postgres the way PostgREST would, as the signed-in user.
import pg from 'pg';
export function pgTransport(pool, userId, faults = { mode: null }) {
  async function asUser(fn) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [userId, JSON.stringify({ sub: userId, role: 'authenticated' })]);
      await c.query('set local role authenticated');
      const r = await fn(c); await c.query('commit'); return r;
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  }
  return {
    faults,
    async put(op) {
      if (faults.mode === 'offline') throw new Error('network down');
      if (faults.delay) await new Promise(r => setTimeout(r, faults.delay));
      const r = await asUser(c => c.query('select * from public.l27_put($1, $2, $3, $4, $5, $6)', [op.col, op.id, op.data, op.base_rev, op.op_id, !!op.delete]));
      if (faults.mode === 'lose-response') { faults.mode = null; throw new Error('connection lost after sending'); }
      return r.rows[0];
    },
    async pull(since) {
      if (faults.mode === 'offline') throw new Error('network down');
      const r = await asUser(c => c.query('select col, id, data, rev, deleted_at, server_seq from public.l27_docs where server_seq > $1 order by server_seq', [since]));
      return r.rows.map(x => ({ ...x, rev: +x.rev, server_seq: +x.server_seq }));
    },
  };
}
