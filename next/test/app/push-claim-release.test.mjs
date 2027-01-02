// Pre-deployment checks for the reminder service change of Jan 2 (evening): a reminder that no device took is no
// longer marked sent. Runs the real tick() from push/index.ts beside the live one (test/fixtures/push-live-v3.ts)
// against a fake database and a fake push service, with made-up records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
// That change is live (test/fixtures/push-live-v4.ts, Jan 2 7:35 PM); the receipt change is checked in push-receipt.test.mjs.
const NEW = load('../fixtures/push-live-v4.ts'), LIVE = load('../fixtures/push-live-v3.ts');
const fn = (src, name) => { const i = src.indexOf(`async function ${name}(`); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
const strip = s => s.replace(/(\w)\s*:\s*(any\[\]|any\b|unknown\b|string\b)/g, '$1').replace(/new Map<[^>]+>/g, 'new Map');
const coreOf = src => src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end'));
function world(src, { updateFails = false, status = () => 201, subs = [{ user_id: 'u1', endpoint: 'e1' }], due = [{ key: 'check:2027-01-05', payload: { body: 'x' } }] } = {}) {
  const db = { sent: new Set(), subs: subs.map(s => ({ ...s })), log: [] };
  const from = t => ({
    update: cols => ({ eq: (a, v1) => ({ eq: async (b, v2) => { if (updateFails) return { error: { message: 'column does not exist' } }; const x = db.subs.find(s => s.user_id === v1 && s.endpoint === v2); if (x) Object.assign(x, cols); db.log.push('mark ' + v2 + ' ' + Object.keys(cols).join('+')); return {}; } }) }),
    select: () => t === 'l27_push_subs' ? Promise.resolve({ data: db.subs.map(s => ({ ...s })) }) : null,
    insert: async r => { if (db.sent.has(r.user_id + '|' + r.key)) return { error: { code: '23505' } }; db.sent.add(r.user_id + '|' + r.key); db.log.push('claim ' + r.key); return {}; },
    delete: () => ({ eq: (a, v1) => ({ eq: async (b, v2) => { if (t === 'l27_push_sent') { db.sent.delete(v1 + '|' + v2); db.log.push('release ' + v2); } else { db.subs = db.subs.filter(s => !(s.user_id === v1 && s.endpoint === v2)); db.log.push('remove ' + v2); } return {}; } }), lt: async () => ({}) }),
  });
  const pushed = [];
  const make = new Function('db', '__send', 'readDocs', 'dueFor', 'keys', 'SUBJECT', coreOf(src).replace(/function dueFor[\s\S]*?\n}\n/, '') + '\n' + (src.includes('async function mark(') ? strip(fn(src, 'mark')) : '') + '\n' + strip(fn(src, 'deliver')).replace('sendPush(', '__send(') + '\n' + strip(fn(src, 'tick')) + '\nreturn tick;');
  const tick = make({ from }, async s => { pushed.push(s.endpoint); return status(s.endpoint); }, async () => ({}), () => due, async () => ({}), 'mailto:x');
  return { db, tick, pushed };
}
test('1. the changes are only the claim release and the delivery times: what is due, and when, is the live code', () => {
  const a = NEW.split('\n'), b = LIVE.split('\n'), gone = b.filter(l => !a.includes(l));
  assert.equal(coreOf(NEW), coreOf(LIVE), 'what is due, and when, is unchanged');
  assert.ok(gone.every(l => /let sent = 0;|sent \+= await deliver|return \{ ok: true, users|else if \(status < 300\) sent\+\+|else console\.log\('push refused'|catch \(e\) \{ console\.log\('push failed'/.test(l)), gone.join('\n'));
  assert.ok(NEW.includes("if (status === 404 || status === 410) await db.from('l27_push_subs').delete()"), 'dead devices are still removed as before');
  assert.ok(/l27_push_sent'\)\.delete\(\)\.eq\('user_id', uid\)\.eq\('key', d\.key\)/.test(NEW));
  for (const n of ['signedIn', 'preview', 'readDocs', 'keys']) assert.equal(fn(NEW, n), fn(LIVE, n), n + ' is unchanged');
});
test('2. today\u2019s case: the only device is gone, so the live code marks it sent and the new code frees it', async () => {
  const L = world(LIVE, { status: () => 410 }), N = world(NEW, { status: () => 410 });
  await L.tick(); await N.tick();
  assert.deepEqual(L.db.log, ['claim check:2027-01-05', 'remove e1']); assert.equal(L.db.sent.size, 1);
  assert.deepEqual(N.db.log, ['claim check:2027-01-05', 'remove e1', 'release check:2027-01-05']); assert.equal(N.db.sent.size, 0);
  assert.deepEqual(N.db.subs, [], 'the dead device is removed, as live does');
});
test('3. once a device is back inside the window, the freed reminder is sent once, and never again after that', async () => {
  const N = world(NEW, { status: () => 410 }); await N.tick();
  N.db.subs.push({ user_id: 'u1', endpoint: 'fresh' });
  let ok = world(NEW); ok.db.sent = N.db.sent; ok.db.subs = N.db.subs;
  const r1 = await ok.tick(), r2 = await ok.tick();
  assert.equal(r1.sent, 1); assert.equal(r1.released, 0); assert.equal(r2.sent, 0); assert.deepEqual(ok.pushed, ['fresh']);
});
test('4. a working device: claimed and sent once, exactly as live', async () => {
  const L = world(LIVE), N = world(NEW); const a = await L.tick(), b = await N.tick(), c = await N.tick();
  assert.equal(a.sent, 1); assert.equal(b.sent, 1); assert.equal(c.sent, 0); assert.deepEqual(N.pushed, ['e1']); assert.deepEqual([...N.db.sent], [...L.db.sent]);
});
test('5. two devices, one dead: the working one gets it, the claim stays, nothing is sent twice', async () => {
  const subs = [{ user_id: 'u1', endpoint: 'dead' }, { user_id: 'u1', endpoint: 'good' }];
  const N = world(NEW, { subs, status: e => (e === 'dead' ? 410 : 201) }); const r = await N.tick(), r2 = await N.tick();
  assert.equal(r.sent, 1); assert.equal(r.released, 0); assert.equal(N.db.sent.size, 1); assert.equal(r2.sent, 0); assert.deepEqual(N.pushed, ['dead', 'good']);
});
test('6. a service outage (500 on every device) is retried by the next run instead of being lost', async () => {
  let down = true; const N = world(NEW, { status: () => (down ? 500 : 201) });
  const r1 = await N.tick(); down = false; const r2 = await N.tick(), r3 = await N.tick();
  assert.equal(r1.sent, 0); assert.equal(r1.released, 1); assert.equal(r2.sent, 1); assert.equal(r3.sent, 0);
});
test('7a. each device keeps its last delivery and its last failure, with only a status number', async () => {
  let code = 201; const subs = [{ user_id: 'u1', endpoint: 'https://push.example/made-up' }];
  const N = world(NEW, { subs, status: () => code }); await N.tick();
  assert.ok(Date.parse(N.db.subs[0].last_ok_at) > 0); assert.equal(N.db.subs[0].last_fail, undefined);
  code = 500; N.db.sent.clear(); await N.tick();
  assert.equal(N.db.subs[0].last_fail, '500'); assert.ok(Date.parse(N.db.subs[0].last_fail_at) > 0); assert.ok(N.db.subs[0].last_ok_at, 'the last success stays');
});
test('7b. if the status columns are missing (before the database change), sending still works', async () => {
  const N = world(NEW, { updateFails: true }), r = await N.tick();
  assert.equal(r.sent, 1); assert.equal(r.released, 0); assert.equal(N.db.sent.size, 1);
});
test('7. the function still writes to l27_push_sent and l27_push_subs only as before, plus the one release', () => {
  const w = src => (src.match(/from\('l27_push_(sent|subs)'\)\.(delete|insert|update|upsert)/g) || []);
  assert.equal(w(NEW).length, w(LIVE).length + 2, 'one release and one status update'); assert.ok(!/\.update\(|\.upsert\(/.test(fn(NEW, 'tick')));
  assert.match(fn(NEW, 'mark'), /\.update\(cols\)\.eq\('user_id', s\.user_id\)\.eq\('endpoint', s\.endpoint\)/, 'status goes only to that device\u2019s own row');
});
