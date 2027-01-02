// Checks for "shown on this device" (Jan 2, evening): each send carries a one-time id; the service worker reports
// back after showing it; the reminder service saves only the time, and only when the id matches. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const NEW = load('../../../push/index.ts'), LIVE = load('../fixtures/push-live-v4.ts'), SW = load('../../sw.js');
const fn = (src, name) => { const i = src.indexOf(`async function ${name}(`); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
const strip = s => s.replace(/(\w)\s*:\s*(any\[\]|any\b|unknown\b|string\b)/g, '$1').replace(/ as any/g, '').replace(/new Map<[^>]+>/g, 'new Map');
function world() {
  const subs = [{ user_id: 'u1', endpoint: 'https://push.example/a' }, { user_id: 'u1', endpoint: 'https://push.example/b' }], sentPayloads = [];
  const upd = (cols) => { const f = {}; const chain = { eq: (k, v) => { f[k] = v; return Object.keys(f).length === 2 ? Promise.resolve((subs.filter(s => Object.entries(f).every(([a, b]) => s[a] === b)).forEach(s => Object.assign(s, cols)), {})) : chain; } }; return chain; };
  const db = { from: () => ({ update: upd, delete: () => ({ eq: () => ({ eq: async () => ({}) }) }) }) };
  const body = 'const ACK = "https://made-up.supabase.co/functions/v1/l27-push";\n' + NEW.match(/const newRid = .*\n/)[0] + strip(fn(NEW, 'mark')) + '\n' + strip(fn(NEW, 'deliver')).replace('sendPush(', '__send(') + '\n' + strip(fn(NEW, 'seen')) + '\nreturn { deliver, seen };';
  const api = new Function('db', '__send', 'keys', 'SUBJECT', 'json', body)(db, async (s, p) => { sentPayloads.push([s.endpoint, p]); return 201; }, async () => ({}), 'x', o => o);
  return { subs, sentPayloads, ...api };
}
test('1. each device gets its own one-time id with the send, and the accepted one is remembered', async () => {
  const w = world(); assert.equal(await w.deliver(w.subs, { title: 'Level 27', body: 'Made-up reminder' }), 2);
  const [a, b] = w.sentPayloads.map(x => x[1]);
  assert.match(a.rid, /^[0-9a-f]{32}$/); assert.notEqual(a.rid, b.rid); assert.equal(a.ack, 'https://made-up.supabase.co/functions/v1/l27-push');
  assert.equal(a.body, 'Made-up reminder', 'the reminder itself is unchanged');
  assert.equal(w.subs[0].last_rid, a.rid); assert.equal(w.subs[1].last_rid, b.rid);
});
test('2. "shown" with the right id saves only the time on that device', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); const rid = w.subs[0].last_rid;
  assert.deepEqual(await w.seen({ endpoint: 'https://push.example/a', rid }), { ok: true });
  assert.ok(Date.parse(w.subs[0].last_seen_at) > 0); assert.equal(w.subs[1].last_seen_at, undefined);
});
test('3. a wrong, old or malformed id changes nothing, and the answer is the same', async () => {
  const w = world(); await w.deliver(w.subs, { body: 'x' }); const other = w.subs[1].last_rid;
  for (const b of [{ endpoint: 'https://push.example/a', rid: other }, { endpoint: 'https://push.example/a', rid: '0'.repeat(32) }, { endpoint: 'https://push.example/a', rid: 'x' }, { endpoint: 'javascript:1', rid: other }, {}, { endpoint: 'https://push.example/a'.padEnd(1200, 'a'), rid: other }])
    assert.deepEqual(await w.seen(b), { ok: true });
  assert.equal(w.subs[0].last_seen_at, undefined); assert.equal(w.subs[1].last_seen_at, undefined);
});
test('4. the service worker reports only to the reminder service\u2019s own address', () => {
  const ackOk = new Function(SW.match(/const ackOk=.*?;\n/)[0] + 'return ackOk;')();
  assert.equal(ackOk('https://made-up.supabase.co/functions/v1/l27-push'), true);
  for (const u of ['http://made-up.supabase.co/functions/v1/l27-push', 'https://evil.example/functions/v1/l27-push', 'https://made-up.supabase.co.evil.example/functions/v1/l27-push', 'https://made-up.supabase.co/functions/v1/other', 'https://made-up.supabase.co/functions/v1/l27-push?x=1', 'https://a:b@made-up.supabase.co/functions/v1/l27-push', 'not a url', undefined])
    assert.equal(ackOk(u), false, String(u));
  assert.match(SW, /await self\.registration\.showNotification\([^)]*\)[^;]*;if\(typeof d\.rid==='string'/, 'it reports only after the notification was shown');
  assert.match(SW, /JSON\.stringify\(\{action:'seen',endpoint:sub\.endpoint,rid:d\.rid\}\)/, 'it sends only the endpoint and the id, no reminder text');
});
test('5. what is due, sending keys, sign-in checks and the claim rules are the live code', () => {
  const core = s => s.slice(s.indexOf('// ---- core start'), s.indexOf('// ---- core end'));
  assert.equal(core(NEW), core(LIVE)); for (const n of ['tick', 'signedIn', 'preview', 'test', 'readDocs', 'keys', 'mark']) assert.equal(fn(NEW, n), fn(LIVE, n), n);
});
test('6. Reminders keeps the two apart: accepted by the push service, and shown on this device when the device said so', () => {
  const src = load('../../js/flows/settings.js'); const part = src.slice(src.indexOf('async function liveReminders'), src.indexOf('export function remindersSheet'));
  assert.match(part, /accepted by the push service/); assert.match(part, /shown on this device: .*\(the device reported it\)/); assert.doesNotMatch(part, /delivered|received/i);
});
