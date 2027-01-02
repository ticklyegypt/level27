// Device linking end to end on the stand-in database (Part A functions, made-up accounts): the app's own link.js
// code asks for a code as a signed-out device, approves it as a signed-in device, and the server function's core
// trades the secret for a sign-in once. Run: node --test test/sync/link.test.mjs (needs the l27v3 stand-in copy).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
const pool = new pg.Pool({ host: process.env.PGHOST || '/tmp/pgt', port: +(process.env.PGPORT || 55432), user: process.env.PGUSER || 'postgres', password: process.env.PGPASSWORD, database: process.env.L27_DB || 'l27v3' });
const A = 'aaaaaaaa-0000-0000-0000-000000000001', B = 'bbbbbbbb-0000-0000-0000-000000000002';
async function as(role, uid, sql, args) { const c = await pool.connect(); try { await c.query('begin'); if (uid) await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]); await c.query(`set local role ${role}`); const r = await c.query(sql, args); await c.query('commit'); return r.rows; } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } }
// A stand-in for supabase-js: rpc() runs the real function as the given role.
const client = (role, uid) => ({ rpc: async (fn, a) => { try { const [k] = Object.keys(a); const rows = await as(role, uid, `select * from public.${fn}($1)`, [a[k]]); return { data: rows.length === 1 && Object.keys(rows[0]).length === 1 ? Object.values(rows[0])[0] : rows, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } } });
const link = await import('../../js/core/link.js');
const src = readFileSync(new URL('../../../link/index.ts', import.meta.url), 'utf8');
const { finishLink } = new Function(src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end')) + '; return { finishLink };')();
const serverDeps = { redeem: async s => (await as('service_role', null, 'select public.l27_link_redeem($1) as who', [s]))[0].who, emailOf: async id => id === A ? 'a@example.test' : null, magic: async () => 'hashed-token' };
await pool.query("insert into auth.users (id) values ($1), ($2) on conflict do nothing", [A, B]);
await pool.query("delete from l27_link_fails"); // stand-in only: a fresh start for each run

test('a new device gets a code, a signed-in device approves it, and the new device signs in once', async () => {
  const newDevice = client('anon'), phone = client('authenticated', A);
  const req = await link.requestCode(newDevice); assert.match(req.code, /^\d{6}$/);
  assert.deepEqual((await finishLink({ secret: req.secret }, serverDeps)).body, { pending: true });
  assert.equal(await link.approveCode(phone, req.code), 'approved');
  assert.deepEqual((await finishLink({ secret: req.secret }, serverDeps)).body, { token_hash: 'hashed-token' });
  assert.deepEqual((await finishLink({ secret: req.secret }, serverDeps)).body, { pending: true }, 'the secret worked twice');
});
test('the whole client flow, with the server function faked over fetch', async () => {
  const newDevice = client('anon'), req = await link.requestCode(newDevice); let calls = 0;
  const fetchImpl = async (url, o) => { calls++; if (calls === 2) await link.approveCode(client('authenticated', A), req.code); const out = await finishLink(JSON.parse(o.body), serverDeps); return { ok: out.status === 200, status: out.status, json: async () => out.body }; };
  const sb = { ...newDevice, auth: { verifyOtp: async ({ token_hash }) => ({ data: { session: { token_hash } }, error: null }) } };
  const out = await link.waitAndSignIn(sb, req, { fetchImpl, cfg: { url: 'https://db.test', key: 'pk' }, every: 1, sleep: async () => {} });
  assert.equal(out.ok, true); assert.equal(out.session.token_hash, 'hashed-token'); assert.equal(calls, 2, 'first call pending, second after approval');
});
test('a wrong code is refused, and 5 wrong codes lock approving for 15 minutes', async () => {
  const phone = client('authenticated', B);
  for (let i = 0; i < 5; i++) assert.equal(await link.approveCode(phone, '000000'), 'wrong code');
  assert.match(await link.approveCode(phone, '000000'), /Too many wrong codes/);
});
test('a code that ran out can\u2019t be used, and waiting stops when it runs out', async () => {
  const req = await link.requestCode(client('anon'));
  await pool.query("update l27_link_requests set expires_at = now() - interval '1 second' where used_at is null");
  assert.equal(await link.approveCode(client('authenticated', A), req.code), 'wrong code');
  const out = await link.waitAndSignIn({}, { ...req, expiresAt: Date.now() - 1 }, { cfg: {}, fetchImpl: async () => { throw new Error('no call expected'); } });
  assert.equal(out.ok, false); assert.match(out.why, /ran out/);
});
test('the server function refuses anything but a 64-character secret', async () => { assert.equal((await finishLink({ secret: 'short' }, serverDeps)).status, 400); assert.equal((await finishLink({}, serverDeps)).status, 400); });
test('a code must be 6 digits before anything is sent', async () => { assert.match(await link.approveCode({ rpc: async () => { throw new Error('sent'); } }, '12 3'), /6 digits/); });
test('passwords: at least 12 characters and typed twice the same', async () => { const sb = { auth: { updateUser: async () => ({ error: null }) } };
  assert.equal((await link.changePassword(sb, 'short', 'short')).ok, false); assert.equal((await link.changePassword(sb, 'a-long-passphrase-1', 'a-long-passphrase-2')).ok, false); assert.equal((await link.changePassword(sb, 'a-long-passphrase-1', 'a-long-passphrase-1')).ok, true); });
test.after(() => pool.end());
