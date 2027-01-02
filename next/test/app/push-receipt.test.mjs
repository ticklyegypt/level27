// Checks for phone receipts (Jan 2, evening, with your rules): accepted, shown and opened are kept apart; each
// notification to each device gets its own one-time id; an id is refused after 24 hours, after a newer send, and for
// a step already counted; forged and replayed receipts change nothing; ids are cleared daily; receipts never cause a
// second send. Fake database and fake push service, made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const NEW = load('../../../push/index.ts'), LIVE = load('../fixtures/push-live-v4.ts'), SW = load('../../sw.js');
const fn = (src, name) => { const i = src.indexOf(`async function ${name}(`); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
const strip = s => s.replace(/(\w)\s*:\s*(any\[\]|any\b|unknown\b|string\b)/g, '$1').replace(/ as any/g, '').replace(/new Map<[^>]+>/g, 'new Map');
function world() {
  const subs = [{ user_id: 'u1', endpoint: 'https://push.example/a' }, { user_id: 'u1', endpoint: 'https://push.example/b' }], sent = [], log = [];
  // A small stand-in for supabase-js update(...).eq/.in/.gt/.lt filters on l27_push_subs.
  const upd = cols => { const f = []; const run = () => { let n = 0; for (const s of subs) if (f.every(x => x(s))) { Object.assign(s, cols); n++; } log.push(Object.keys(cols).join('+') + ' x' + n); return { error: null }; };
    const chain = { eq: (k, v) => (f.push(s => s[k] === v), chain), in: (k, vs) => (f.push(s => vs.includes(s[k])), chain), gt: (k, v) => (f.push(s => s[k] != null && s[k] > v), chain), lt: (k, v) => (f.push(s => s[k] != null && s[k] < v), chain), then: (ok, no) => Promise.resolve(run()).then(ok, no) }; return chain; };
  const db = { from: t => (t === 'l27_push_sent' ? { insert: () => { throw new Error('receipts must never touch the sent-reminder log'); }, delete: () => { throw new Error('receipts must never touch the sent-reminder log'); } } : { update: upd, delete: () => ({ eq: () => ({ eq: async () => ({}) }) }) }) };
  const body = 'const ACK = "https://made-up.supabase.co/functions/v1/l27-push";\n' + NEW.match(/const newRid = .*\n/)[0] + NEW.match(/const RECEIPT_HOURS = .*\n/)[0] + ['mark', 'deliver', 'receipt', 'tidyReceipts'].map(n => strip(fn(NEW, n)).replace('sendPush(', '__send(')).join('\n') + '\nreturn { deliver, receipt, tidyReceipts };';
  const api = new Function('db', '__send', 'keys', 'SUBJECT', body)(db, async (s, p) => { sent.push([s.endpoint, p]); return 201; }, async () => ({}), 'x');
  return { subs, sent, log, ...api };
}
const A = 'https://push.example/a', H = 36e5;
test('1. accepted: each device gets its own one-time id per send, remembered with its time and state "sent"', async () => {
  const w = world(); assert.equal(await w.deliver(w.subs, { title: 'Level 27', body: 'Made-up reminder' }), 2);
  const [a, b] = w.sent.map(x => x[1]); assert.match(a.rid, /^[0-9a-f]{32}$/); assert.notEqual(a.rid, b.rid); assert.equal(a.body, 'Made-up reminder');
  assert.equal(w.subs[0].last_rid, a.rid); assert.equal(w.subs[0].rid_state, 'sent'); assert.ok(w.subs[0].last_ok_at && w.subs[0].last_rid_at);
  assert.equal(w.subs[0].last_seen_at, undefined, 'accepted is not shown');
});
test('2. shown, then opened: each step saves only its own time, once', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); const rid = w.subs[0].last_rid, now = Date.parse(w.subs[0].last_rid_at) + 60e3;
  await w.receipt({ kind: 'shown', endpoint: A, rid }, now); assert.equal(w.subs[0].rid_state, 'shown'); const seen = w.subs[0].last_seen_at; assert.ok(seen); assert.equal(w.subs[0].last_opened_at, undefined);
  await w.receipt({ kind: 'shown', endpoint: A, rid }, now + 60e3); assert.equal(w.subs[0].last_seen_at, seen, 'a replayed "shown" changes nothing');
  await w.receipt({ kind: 'opened', endpoint: A, rid }, now + 120e3); assert.equal(w.subs[0].rid_state, 'opened'); const op = w.subs[0].last_opened_at; assert.ok(op);
  await w.receipt({ kind: 'opened', endpoint: A, rid }, now + 180e3); assert.equal(w.subs[0].last_opened_at, op, 'a replayed "opened" changes nothing');
  await w.receipt({ kind: 'shown', endpoint: A, rid }, now + 240e3); assert.equal(w.subs[0].rid_state, 'opened', 'no going back to shown');
  assert.equal(w.subs[1].rid_state, 'sent', 'the other device is untouched');
});
test('3. forged, swapped, expired or superseded ids change nothing, and every answer is the same', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); const t0 = Date.parse(w.subs[0].last_rid_at), ridA = w.subs[0].last_rid, ridB = w.subs[1].last_rid;
  for (const b of [{ kind: 'shown', endpoint: A, rid: ridB }, { kind: 'shown', endpoint: A, rid: '0'.repeat(32) }, { kind: 'shown', endpoint: A, rid: 'nope' }, { kind: 'read', endpoint: A, rid: ridA }, { kind: 'shown', endpoint: 'javascript:1', rid: ridA }, {}])
    assert.deepEqual(await w.receipt(b, t0 + 60e3), { ok: true });
  assert.deepEqual(await w.receipt({ kind: 'shown', endpoint: A, rid: ridA }, t0 + 25 * H), { ok: true }); // older than 24 hours
  assert.equal(w.subs[0].rid_state, 'sent'); assert.equal(w.subs[0].last_seen_at, undefined);
  await w.deliver(w.subs, { body: 'newer' }); await w.receipt({ kind: 'shown', endpoint: A, rid: ridA }, Date.now()); assert.equal(w.subs[0].last_seen_at, undefined, 'an id from an older notification is refused');
});
test('4. ids older than 24 hours are cleared by the daily tidy; newer ones and the times stay', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); const t0 = Date.parse(w.subs[0].last_rid_at);
  await w.receipt({ kind: 'shown', endpoint: A, rid: w.subs[0].last_rid }, t0 + 60e3); const seen = w.subs[0].last_seen_at;
  await w.tidyReceipts(t0 + 60e3); assert.ok(w.subs[0].last_rid, 'a fresh id is kept');
  await w.tidyReceipts(t0 + 25 * H); assert.equal(w.subs[0].last_rid, null); assert.equal(w.subs[0].rid_state, null); assert.equal(w.subs[0].last_seen_at, seen, 'the last shown time stays');
  assert.match(fn(NEW, 'tick'), /if \(now\.mins < 5\) await tidyReceipts\(\);/, 'runs once a day inside the existing 5-minute job: no new scheduled job');
});
test('5. receipts never touch the sent-reminder log, so a lost or failed receipt can never cause a second send', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); await w.receipt({ kind: 'shown', endpoint: A, rid: w.subs[0].last_rid }); // the fake log throws if touched
  assert.doesNotMatch(fn(NEW, 'receipt') + fn(NEW, 'tidyReceipts'), /l27_push_sent/);
  const claims = s => (s.match(/l27_push_sent'\)\.(insert|delete)/g) || []).length; assert.equal(claims(fn(NEW, 'tick')), claims(fn(LIVE, 'tick')), 'claim rules as live');
});
test('6. the service worker reports shown after showing and opened after a tap, only to the reminder service', () => {
  const ackOk = new Function(SW.match(/const ackOk=.*?;\n/)[0] + 'return ackOk;')();
  assert.equal(ackOk('https://made-up.supabase.co/functions/v1/l27-push'), true);
  for (const u of ['http://made-up.supabase.co/functions/v1/l27-push', 'https://evil.example/functions/v1/l27-push', 'https://made-up.supabase.co.evil.example/functions/v1/l27-push', 'https://made-up.supabase.co/functions/v1/other', 'https://made-up.supabase.co/functions/v1/l27-push?x=1', 'not a url', undefined]) assert.equal(ackOk(u), false, String(u));
  assert.match(SW, /await self\.registration\.showNotification\([^;]*data:\{url:'\.\/live\.html',rid:d\.rid,ack:d\.ack\}\}\);await receipt\(d,'shown'\)/);
  assert.match(SW, /notificationclick',e=>\{e\.notification\.close\(\);e\.waitUntil\(receipt\(e\.notification\.data,'opened'\)\)/);
  assert.match(SW, /JSON\.stringify\(\{action:'receipt',kind,endpoint:sub\.endpoint,rid:d\.rid\}\)/, 'only the step, the address and the id: no reminder text');
});
test('7. what is due, sending keys, sign-in checks and claims are the live code', () => {
  const core = s => s.slice(s.indexOf('// ---- core start'), s.indexOf('// ---- core end'));
  assert.equal(core(NEW), core(LIVE)); for (const n of ['signedIn', 'preview', 'test', 'readDocs', 'keys', 'mark']) assert.equal(fn(NEW, n), fn(LIVE, n), n);
});
test('8. Reminders keeps the three apart and never says read', () => {
  const src = load('../../js/flows/settings.js'), part = src.slice(src.indexOf('async function liveReminders'), src.indexOf('export function remindersSheet'));
  assert.match(part, /accepted by the push service/); assert.match(part, /shown on this device: .*\(the device reported it\)/); assert.match(part, /tapped open here/);
  assert.match(part, /doesn\\u2019t tell whether it was read/); assert.doesNotMatch(part, /delivered|received|you read|has been read|you.ve read/i);
});
