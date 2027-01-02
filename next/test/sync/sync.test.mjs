// V2 sync engine tests against the stand-in Postgres with Part A (and then Part B), fake accounts and fake data only.
import { IDBFactory } from 'fake-indexeddb';
import pg from 'pg';
import { createSync, openStore, merge, backoff } from '../../js/sync/engine.js';
import { pgTransport } from './transport-pg.mjs';

const DBNAME = process.argv[2] || 'l27sync';
const pool = new pg.Pool({ host: process.env.PGHOST || '/tmp/pgt', port: +(process.env.PGPORT || 55432), user: process.env.PGUSER || 'postgres', password: process.env.PGPASSWORD, database: DBNAME, max: 20 });
const U = 'aaaaaaaa-0000-0000-0000-000000000001';
let pass = 0, fail = 0;
const check = (name, cond, got) => { if (cond) { pass++; console.log('pass  ' + name); } else { fail++; console.log('FAIL  ' + name + '  got: ' + JSON.stringify(got)); } };
const q = async (sql, args) => (await pool.query(sql, args)).rows;
const server = async (col, id) => (await q('select data, rev::int, deleted_at from l27_docs where user_id=$1 and col=$2 and id=$3', [U, col, id]))[0];
const sharedLock = () => { let p = Promise.resolve(); return fn => { const r = p.then(fn); p = r.catch(() => {}); return r; }; };

async function device(name, idb = new IDBFactory(), lock) {
  const db = await openStore(idb, 'l27v2-' + name);
  const t = pgTransport(pool, U);
  const s = createSync({ db, transport: t, lock });
  return { s, t, db, idb, name, close() { s.stop(); db.close(); } };
}
const day = 'days', D = '2027-02-02';

// 1. A change made offline is kept in the outbox, survives closing the app, and is sent after reopening.
let A = await device('A');
A.t.faults.mode = 'offline';
await A.s.put(day, D, { water: 1 });
await A.s.flush();
check('offline: change kept on the device', (await A.s.read(day, D)).data.water === 1, await A.s.read(day, D));
check('offline: change waits in the outbox', (await A.s.pending()).length === 1, (await A.s.pending()).length);
check('offline: nothing reached the server', !(await server(day, D)), await server(day, D));
const idbA = A.idb; A.close();
A = await device('A', idbA);
check('reopen: the waiting change is still there', (await A.s.pending()).length === 1, (await A.s.pending()).length);
check('reopen: the device still shows it', (await A.s.read(day, D)).data.water === 1, await A.s.read(day, D));
await A.s.flush();
check('back online: change saved on the server', (await server(day, D))?.data.water === 1 && (await server(day, D)).rev === 1, await server(day, D));
check('back online: outbox empty', (await A.s.pending()).length === 0, (await A.s.pending()).length);

// 2. The connection drops after the server saved a change: the repeat is recognised and applied once.
await A.s.put(day, D, { water: 2 });
A.t.faults.mode = 'lose-response';
await A.s.flush();
check('lost reply: change still waits on the device', (await A.s.pending()).length === 1, (await A.s.pending()).length);
await A.s.flush();
const s2 = await server(day, D);
check('lost reply: saved once, version 2 not 3', s2.rev === 2 && s2.data.water === 2, s2);
const opsFor = async id => +(await q('select count(*) from l27_ops where user_id=$1 and id=$2', [U, id]))[0].count;
check('lost reply: one entry in the change log for it', await opsFor(D) === 2, await opsFor(D));
check('lost reply: device shows version 2', (await A.s.read(day, D)).rev === 2, await A.s.read(day, D));

// 3. Two devices change different parts of the same day at the same moment: both changes are kept.
const B = await device('B');
await B.s.pull();
check('device B sees version 2', (await B.s.read(day, D))?.rev === 2, await B.s.read(day, D));
await A.s.put(day, D, { water: 3 });
await B.s.put(day, D, { water: 2, prayers: ['Fajr'] });
A.t.faults.delay = 30; B.t.faults.delay = 30;
await Promise.all([A.s.flush(), B.s.flush()]);
await A.s.flush(); await B.s.flush();
A.t.faults.delay = 0; B.t.faults.delay = 0;
const s3 = await server(day, D);
check('same moment: water from A and prayers from B both kept', s3.data.water === 3 && s3.data.prayers?.[0] === 'Fajr', s3);
check('same moment: nothing waits on either device', (await A.s.pending()).length + (await B.s.pending()).length === 0, 0);
const conflictsLogged = +(await q("select count(*) from l27_conflicts where user_id=$1 and id=$2", [U, D]))[0].count;
check('same moment: the server kept the clash for review', conflictsLogged >= 1, conflictsLogged);
await A.s.pull(); await B.s.pull();
const a3 = await A.s.read(day, D), b3 = await B.s.read(day, D);
check('same moment: both devices end up the same as the server', JSON.stringify(a3.data) === JSON.stringify(s3.data) && JSON.stringify(b3.data) === JSON.stringify(s3.data) && a3.rev === s3.rev && b3.rev === s3.rev, { a3, b3, s3 });

// 4. Both devices change the same field: the server's value stays, the other value is kept for review, nothing lost.
await A.s.put(day, D, { ...s3.data, water: 5 });
await B.s.put(day, D, { ...s3.data, water: 6 });
await A.s.flush(); await B.s.flush();
const s4 = await server(day, D);
const bc = await B.s.conflicts();
check('same field: server keeps the first save (5)', s4.data.water === 5, s4);
check('same field: the other value (6) kept for review', bc.some(c => c.device.water === 6 && c.fields.includes('water')), bc);
check('same field: prayers untouched', s4.data.prayers?.[0] === 'Fajr', s4);

// 5. Lists of items with ids: spending added on two devices at once is combined, not replaced.
await A.s.pull(); await B.s.pull();
const base5 = (await A.s.read(day, D)).data;
await A.s.put(day, D, { ...base5, spends: [{ t: 1, a: 50, n: 'Tea' }] });
await B.s.put(day, D, { ...base5, spends: [{ t: 2, a: 20, n: 'Bus' }] });
await A.s.flush(); await B.s.flush(); await A.s.flush();
const s5 = await server(day, D);
check('lists: both spending items kept', (s5.data.spends || []).length === 2, s5.data.spends);

// 6. The current app (V1) saves in between: V2's older change doesn't overwrite it.
await A.s.pull();
await A.s.put('tasks', 't9', { title: 'From V2' });
await A.s.flush();
await A.s.put('tasks', 't9', { title: 'From V2', done: true });
const c = await pool.connect();
await c.query('begin'); await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [U, JSON.stringify({ sub: U, role: 'authenticated' })]);
await c.query('set local role authenticated');
const v1 = await c.query("insert into l27_docs (user_id,col,id,data,updated_at) values ($1,'tasks','t9','{\"title\":\"Renamed in V1\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at returning rev", [U]).then(() => 'ok', e => 'refused: ' + e.code);
await c.query('commit'); c.release();
await A.s.flush(); await A.s.flush();
const s6 = await server('tasks', 't9');
if (v1 === 'ok') check('V1 in between: V1 rename kept and V2 tick kept', s6.data.title === 'Renamed in V1' && s6.data.done === true, s6);
else check('V1 in between (after Part B): V1 direct save refused, V2 tick saved', s6.data.done === true && s6.data.title === 'From V2', { v1, s6 });

// 7. Ten saves on the same version at exactly the same time: the database lets one through and flags the rest.
const t7 = pgTransport(pool, U);
const cur7 = await server('tasks', 't9');
const res7 = await Promise.all(Array.from({ length: 10 }, (_, i) => t7.put({ col: 'tasks', id: 't9', data: { title: 'race ' + i }, base_rev: cur7.rev, op_id: crypto.randomUUID(), delete: false })));
check('10 at once: exactly 1 saved, 9 kept as conflicts', res7.filter(r => r.status === 'ok').length === 1 && res7.filter(r => r.status === 'conflict').length === 9, res7.map(r => r.status));
check('10 at once: version went up by exactly 1', (await server('tasks', 't9')).rev === cur7.rev + 1, await server('tasks', 't9'));

// 8. A delete from V2 only marks the record; its content stays on the server.
await A.s.pull();
await A.s.put('tasks', 't8', { title: 'To remove' }); await A.s.flush();
await A.s.remove('tasks', 't8'); await A.s.flush();
const s8 = await server('tasks', 't8');
check('delete: marked deleted, content kept', !!s8.deleted_at && s8.data.title === 'To remove', s8);
await B.s.pull();
check('delete: other device no longer lists it', !(await B.s.list('tasks')).some(t => t.id === 't8'), await B.s.list('tasks'));

// 9. Waiting times after a failure: 2 s, 4 s, 8 s ... never more than 5 minutes.
check('retry waits 2 s, 4 s, 8 s, capped at 5 min', backoff(0) === 2000 && backoff(1) === 4000 && backoff(2) === 8000 && backoff(20) === 300000, [backoff(0), backoff(1), backoff(2), backoff(20)]);

// 10. Two tabs of the same browser: only one sends at a time, and each change goes out once.
const shared = new IDBFactory(); const L = sharedLock();
const T1 = await device('tab', shared, L), T2 = await device('tab', shared, L);
const before10 = +(await q('select count(*) from l27_ops where user_id=$1', [U]))[0].count;
for (let i = 0; i < 5; i++) await (i % 2 ? T1 : T2).s.put('tasks', 'tab' + i, { n: i });
await Promise.all([T1.s.flush(), T2.s.flush(), T1.s.flush(), T2.s.flush()]);
await T1.s.flush();
const after10 = +(await q('select count(*) from l27_ops where user_id=$1', [U]))[0].count;
check('two tabs: 5 changes sent, each once', after10 - before10 === 5, after10 - before10);

// 11. The merge rules on their own.
const m = merge({ a: 1, b: 1, l: [{ id: 1 }] }, { a: 2, b: 1, l: [{ id: 1 }, { id: 2 }] }, { a: 1, b: 3, l: [{ id: 1 }, { id: 3 }] });
check('merge: each side\'s own change kept, lists combined', m.data.a === 2 && m.data.b === 3 && m.data.l.length === 3 && !m.clash.length, m);
const m2 = merge({ l: [{ id: 1 }, { id: 2 }] }, { l: [{ id: 2 }] }, { l: [{ id: 1 }, { id: 2 }, { id: 3 }] });
check('merge: an item removed on one device stays removed', m2.data.l.map(x => x.id).join() === '2,3', m2.data.l);

for (const d of [A, B, T1, T2]) d.close();
await pool.end();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
