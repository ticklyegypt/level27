// This device's notifications repair themselves when the reminder service removed a dead subscription.
// Fake browser, fake service and fake database only.
import test from 'node:test';
import assert from 'node:assert/strict';
function setup({ permission = 'granted', browserSub = 'dead', server = [], want, saved, vapidOk = true, offline = false } = {}) {
  const calls = [], rows = [], store = new Map();
  if (want !== undefined) store.set('l27.push.wanted', want); if (saved) store.set('l27.push.endpoint', saved);
  let sub = null, n = 0;
  const mkSub = ep => ({ endpoint: ep, toJSON: () => ({ endpoint: ep, keys: { p256dh: 'P', auth: 'A' } }), unsubscribe: async () => { calls.push('unsub ' + ep); if (sub?.endpoint === ep) sub = null; } });
  if (browserSub) sub = mkSub(browserSub);
  const reg = { scope: 'https://x/next/', pushManager: { getSubscription: async () => sub, subscribe: async () => { calls.push('subscribe'); return (sub = mkSub('fresh' + (++n))); } } };
  Object.assign(globalThis, { location: { protocol: 'https:' }, atob: s => Buffer.from(s, 'base64').toString('binary') });
  globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) };
  globalThis.window = { PushManager: function () {}, Notification: {} };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140', serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } }, configurable: true });
  globalThis.Notification = { permission, requestPermission: async () => { throw new Error('repair must never ask'); } };
  const q = t => ({
    select: () => ({ eq: (c, v) => ({ limit: async () => offline ? { error: { message: 'offline' } } : { data: server.filter(e => e === v).map(e => ({ endpoint: e })) } }) }),
    upsert: async r => { rows.push(['upsert', t, r.endpoint, r.user_id]); server.push(r.endpoint); return {}; },
    delete: () => ({ eq: (a, u) => ({ eq: async (b, ep) => { rows.push(['delete', t, ep, u]); server.splice(0, server.length, ...server.filter(e => e !== ep)); return {}; } }) }),
  });
  const fetchImpl = async (url, o = {}) => { calls.push((o.method || 'GET') + ' ' + url.replace('https://db.test', '')); return vapidOk ? { ok: true, json: async () => ({ publicKey: Buffer.alloc(65, 4).toString('base64url') }) } : { ok: false, status: 503 }; };
  return { calls, rows, store, server, sb: { from: q }, fetchImpl, cfg: { url: 'https://db.test', key: 'pk' } };
}
const { checkAndRepair, notHere } = await import('../../js/core/push.js');
const run = (e, now = 1e12) => checkAndRepair({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl, now });

test('the phone\u2019s case: the service removed its dead subscription, so a new one is made and saved, without a test or a prompt', async () => {
  const e = setup({ browserSub: 'dead', server: [] }), o = await run(e);
  assert.deepEqual(o, { state: 'on', repaired: true });
  assert.deepEqual(e.calls, ['GET /functions/v1/l27-push?vapid=1', 'unsub dead', 'subscribe']);
  assert.deepEqual(e.rows, [['upsert', 'l27_push_subs', 'fresh1', 'u1']]);
  assert.ok(!e.calls.some(c => c.startsWith('POST')), 'no test notification');
  assert.equal(e.store.get('l27.push.wanted'), '1'); assert.equal(e.store.get('l27.push.endpoint'), 'fresh1');
});
test('working device: nothing is written', async () => {
  const e = setup({ browserSub: 'good', server: ['good'] }), o = await run(e);
  assert.deepEqual(o, { state: 'on' }); assert.equal(e.rows.length, 0); assert.ok(!e.calls.includes('subscribe'));
});
test('offline: the account can\u2019t be asked, so nothing changes and no warning shows', async () => {
  const e = setup({ browserSub: 'good', offline: true }), o = await run(e);
  assert.equal(o.state, 'unknown'); assert.equal(e.rows.length, 0); assert.equal(e.calls.length, 0);
});
test('turned off on this device: stays off, no repair', async () => {
  const e = setup({ browserSub: null, want: '0' }); assert.equal((await run(e)).state, 'chosen-off'); assert.equal(e.calls.length, 0);
  const f = setup({ browserSub: null }); notHere(); assert.equal((await run(f)).state, 'chosen-off'); assert.equal(f.rows.length, 0);
});
test('never turned on here: reported as off, nothing subscribed', async () => {
  const e = setup({ browserSub: null, permission: 'default' }), o = await run(e);
  assert.equal(o.state, 'off'); assert.equal(e.calls.length, 0); assert.equal(e.rows.length, 0);
});
test('blocked in the browser: reported, nothing tried', async () => {
  const e = setup({ permission: 'denied', want: '1' }); assert.equal((await run(e)).state, 'blocked'); assert.equal(e.calls.length, 0);
});
test('wanted but the permission was reset: broken, and it never asks by itself', async () => {
  const e = setup({ permission: 'default', browserSub: null, want: '1' }), o = await run(e);
  assert.equal(o.state, 'broken'); assert.equal(e.calls.length, 0);
});
test('a renewed subscription the account hasn\u2019t seen is saved as it is', async () => {
  const e = setup({ browserSub: 'renewed', saved: 'old', want: '1', server: [] }), o = await run(e);
  assert.deepEqual(o, { state: 'on', repaired: true }); assert.deepEqual(e.calls, []); assert.deepEqual(e.rows.slice(0, 1), [['upsert', 'l27_push_subs', 'renewed', 'u1']]);
});
test('repair is tried at most once every 10 minutes, so it can never loop', async () => {
  const e = setup({ browserSub: 'dead', vapidOk: false }), a = await run(e, 1e12), b = await run(e, 1e12 + 60e3);
  assert.equal(a.state, 'broken'); assert.match(a.why, /503/); assert.equal(b.state, 'broken'); assert.match(b.why, /few minutes/);
  assert.equal(e.calls.filter(c => c.startsWith('GET')).length, 1);
  const c = await run(e, 1e12 + 11 * 60e3); assert.equal(c.state, 'broken'); assert.equal(e.calls.filter(c => c.startsWith('GET')).length, 2);
});
test('the app wires the check, the warning and the worker\u2019s renewal message', async () => {
  const fs = await import('node:fs'), main = fs.readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8'), sw = fs.readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  assert.match(main, /checkAndRepair/); assert.match(main, /Notifications are off on this device/); assert.match(main, /data-act="push-skip"/);
  assert.match(main, /if \(accountMode\(\)\) top \+= pushBanner\(\)/, 'the warning is for the account only, never the demo');
  assert.match(sw, /addEventListener\('pushsubscriptionchange'/); assert.match(sw, /l27-push-changed/);
});
test('Turn on with a dead subscription still in the browser makes a fresh one instead of saving the dead one again', async () => {
  const { turnOn } = await import('../../js/core/push.js');
  const e = setup({ browserSub: 'dead', server: [], permission: 'granted' });
  globalThis.Notification.requestPermission = async () => 'granted';
  e.sb.auth = { getSession: async () => ({ data: { session: { access_token: 't' } } }) };
  const f = e.fetchImpl; e.fetchImpl = async (u, o = {}) => (o.method === 'POST' ? (e.calls.push('POST test'), { ok: true, json: async () => ({ devices: 1, sent: 1 }) }) : f(u, o));
  const o = await turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl });
  assert.equal(o.ok, true); assert.ok(e.calls.includes('unsub dead')); assert.deepEqual(e.rows, [['upsert', 'l27_push_subs', 'fresh1', 'u1']]);
});
test('no duplicate rows: a renewed subscription replaces this device\u2019s older row in the account', async () => {
  const e = setup({ browserSub: 'renewed', saved: 'old', want: '1', server: ['old'] }), o = await run(e);
  assert.deepEqual(o, { state: 'on', repaired: true });
  assert.deepEqual(e.rows, [['upsert', 'l27_push_subs', 'renewed', 'u1'], ['delete', 'l27_push_subs', 'old', 'u1']]);
  assert.deepEqual(e.server, ['renewed']);
});
test('a failed recovery stays visible: the last check is kept on the device with its reason', async () => {
  const { lastCheck } = await import('../../js/core/push.js');
  const e = setup({ browserSub: 'dead', vapidOk: false }); await run(e, 5e12);
  const l = lastCheck(); assert.equal(l.state, 'broken'); assert.match(l.why, /503/); assert.equal(l.at, 5e12);
  const f = setup({ browserSub: 'good', offline: true }); f.store.set('l27.push.lastCheck', JSON.stringify(l)); await run(f);
  assert.deepEqual(lastCheck(), l, 'an offline check does not hide the last real result');
});
test('manual Turn off is never overridden, even with a dead subscription left in the browser', async () => {
  const e = setup({ browserSub: 'dead', server: [], want: '0' }), o = await run(e);
  assert.equal(o.state, 'chosen-off'); assert.deepEqual(e.calls, []); assert.deepEqual(e.rows, []);
});
test('blocked permission is never overridden, whatever this device chose before', async () => {
  for (const want of ['1', undefined]) { const e = setup({ permission: 'denied', browserSub: 'dead', server: [], want }), o = await run(e);
    assert.equal(o.state, 'blocked'); assert.deepEqual(e.calls, []); assert.deepEqual(e.rows, []); }
});
test('the Reminders wording says accepted by the push service, never received or delivered', async () => {
  const fs = await import('node:fs'), src = fs.readFileSync(new URL('../../js/flows/settings.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('async function liveReminders'), src.indexOf('export function remindersSheet'));
  assert.match(part, /accepted by the push service/); assert.doesNotMatch(part, /delivered|received/i);
});
