// Turning notifications on and off for one device, with a fake browser, fake service and fake database.
import test from 'node:test';
import assert from 'node:assert/strict';
function setup({ permission = 'default', answer = 'granted', vapidOk = true, oldSub = false } = {}) {
  const calls = [], rows = [];
  let sub = null; const mkSub = ep => ({ endpoint: ep, toJSON: () => ({ endpoint: ep, keys: { p256dh: 'P', auth: 'A' } }), unsubscribe: async () => { calls.push('unsub ' + ep); if (ep === 'new') sub = null; } });
  const reg = { scope: 'https://x/next/', pushManager: { getSubscription: async () => sub, subscribe: async o => { calls.push('subscribe ' + o.applicationServerKey.length); return (sub = mkSub('new')); } } };
  const root = { scope: 'https://x/', pushManager: { getSubscription: async () => oldSub ? mkSub('old') : null } };
  Object.assign(globalThis, { location: { protocol: 'https:' }, atob: s => Buffer.from(s, 'base64').toString('binary') });
  globalThis.window = { PushManager: function () {}, Notification: {} };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140', serviceWorker: { ready: Promise.resolve(reg), getRegistration: async s => s === '/' ? root : reg } }, configurable: true });
  globalThis.Notification = { permission, requestPermission: async () => { globalThis.Notification.permission = answer; return answer; } };
  const q = t => ({ upsert: async r => { rows.push(['upsert', t, r]); return {}; }, delete: () => ({ eq: (a, b) => ({ eq: async (c, d) => { rows.push(['delete', t, b, d]); return {}; } }) }) });
  const sb = { from: q, auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } };
  const fetchImpl = async (url, o = {}) => { calls.push((o.method || 'GET') + ' ' + url.replace('https://db.test', '')); if (url.includes('vapid')) return vapidOk ? { ok: true, json: async () => ({ publicKey: Buffer.alloc(65, 4).toString('base64url') }) } : { ok: false, status: 503 }; return { ok: true, json: async () => ({ devices: 1, sent: 1 }) }; };
  return { calls, rows, sb, fetchImpl, cfg: { url: 'https://db.test', key: 'pk' } };
}
const push = await import('../../js/core/push.js');
test('turning on: permission, subscribe with the service key, save this device, send a test', async () => {
  const e = setup(), o = await push.turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl });
  assert.equal(o.ok, true); assert.equal(o.test.sent, 1); assert.ok(e.calls.includes('subscribe 65'));
  assert.deepEqual(e.rows[0].slice(0, 2), ['upsert', 'l27_push_subs']); assert.equal(e.rows[0][2].device, 'Chrome on Android'); assert.equal(e.rows[0][2].user_id, 'u1');
  assert.ok(e.calls.some(c => c === 'POST /functions/v1/l27-push'));
});
test('the old app\u2019s copy on this device is removed, so each reminder arrives once', async () => {
  const e = setup({ oldSub: true }); await push.turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl });
  assert.ok(e.rows.some(r => r[0] === 'delete' && r[3] === 'old')); assert.ok(e.calls.includes('unsub old'));
});
test('refused permission: nothing is subscribed or saved', async () => {
  const e = setup({ answer: 'denied' }), o = await push.turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl });
  assert.equal(o.ok, false); assert.match(o.why, /blocked/); assert.equal(e.rows.length, 0); assert.ok(!e.calls.some(c => c.startsWith('subscribe')));
});
test('service down: nothing is saved', async () => { const e = setup({ vapidOk: false }), o = await push.turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl }); assert.equal(o.ok, false); assert.equal(e.rows.length, 0); });
test('turning off removes only this device', async () => { const e = setup(); await push.turnOn({ sb: e.sb, userId: 'u1', cfg: e.cfg, fetchImpl: e.fetchImpl }); e.rows.length = 0;
  const o = await push.turnOff({ sb: e.sb, userId: 'u1' }); assert.equal(o.ok, true); assert.deepEqual(e.rows, [['delete', 'l27_push_subs', 'u1', 'new']]); assert.equal(await push.pushStatus(), 'off'); });
test('status: blocked when the browser blocks it', async () => { setup({ permission: 'denied' }); assert.equal(await push.pushStatus(), 'blocked'); });

test("today's reminders asks the service with your sign-in and sends nothing else", async () => {
  const { todayPreview } = await import('../../js/core/push.js?preview');
  const seen = [];
  const sb = { auth: { getSession: async () => ({ data: { session: { access_token: 'T' } } }) } };
  const fetchImpl = async (u, o) => { seen.push([u, o.headers.Authorization, JSON.parse(o.body).action]); return { ok: true, json: async () => ({ ok: true, date: '2027-01-22', devices: 1, reminders: [{ at: '9:30 PM', body: 'x' }] }) }; };
  const out = await todayPreview({ sb, cfg: { url: 'https://p.supabase.co', key: 'anon' }, fetchImpl });
  assert.equal(out.reminders.length, 1);
  assert.deepEqual(seen, [['https://p.supabase.co/functions/v1/l27-push', 'Bearer T', 'preview']]);
  const none = await todayPreview({ sb: { auth: { getSession: async () => ({ data: {} }) } }, cfg: { url: 'u', key: 'k' }, fetchImpl });
  assert.match(none.error, /Sign in again/); assert.equal(seen.length, 1);
});
