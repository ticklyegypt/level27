// Notifications for the account (V2). Turning them on asks the browser, subscribes this device with the reminder
// service's public key and saves the subscription to your own row in l27_push_subs (row security: yours only).
// Nothing here runs in the demo. The reminder service itself is push/index.ts (l27-push).
const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
const fnUrl = cfg => (cfg?.url || '') + '/functions/v1/l27-push';
function keyBytes(b64) { const s = b64.replace(/-/g, '+').replace(/_/g, '/'), pad = '='.repeat((4 - s.length % 4) % 4), raw = atob(s + pad); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
function deviceName(ua = navigator.userAgent) { const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Device', br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'browser'; return `${br} on ${os}`; }
async function ownRegistration() { return navigator.serviceWorker.ready; }
// What this device chose, kept on the device only: '1' after Turn on, '0' after Turn off or "Not on this device".
// The endpoint last saved to the account tells a dead subscription (the service removed it) from a new one.
const WANT = 'l27.push.wanted', SAVED = 'l27.push.endpoint', TRIED = 'l27.push.repairAt', LAST = 'l27.push.lastCheck';
const local = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const getL = k => local()?.getItem(k) ?? null, setL = (k, v) => { try { local()?.setItem(k, v); } catch { /* private mode */ } };
/** true or false when the account answered, null when it couldn't be asked (offline). Reads your own rows only. */
async function serverHas(sb, endpoint) {
  try { const r = await sb.from('l27_push_subs').select('endpoint').eq('endpoint', endpoint).limit(1); return r.error ? null : r.data.length > 0; } catch { return null; }
}
async function freshSubscription(reg, publicKey, stale) {
  if (stale) { try { await stale.unsubscribe(); } catch { /* already gone */ } }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
}
async function save(sb, userId, sub) {
  const j = sub.toJSON();
  const r = await sb.from('l27_push_subs').upsert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName(), updated_at: new Date().toISOString() });
  if (r.error) return r;
  // One row per device: this device's earlier subscription, if the account still has it, is removed, so no
  // reminder arrives twice. Only that one endpoint, only in your own rows.
  const prev = getL(SAVED);
  if (prev && prev !== j.endpoint) { try { await sb.from('l27_push_subs').delete().eq('user_id', userId).eq('endpoint', prev); } catch { /* the next save tries again */ } }
  setL(SAVED, j.endpoint); setL(WANT, '1');
  return r;
}

/** 'unsupported' | 'blocked' | 'off' | 'on' for this device. */
export async function pushStatus() {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await ownRegistration(), sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
/**
 * Turn notifications on for this device. deps: {sb, userId, cfg, fetchImpl}. Returns {ok, why?, test?}.
 * The old app's subscription on this device (made by the root service worker) is removed, so you never get two.
 */
export async function turnOn({ sb, userId, cfg = window.L27_CONFIG, fetchImpl = fetch }) {
  if (!supported()) return { ok: false, why: 'This browser can\u2019t show notifications from Level 27.' };
  const p = await Notification.requestPermission();
  if (p !== 'granted') return { ok: false, why: p === 'denied' ? 'Notifications are blocked for this site. Allow them in the browser\u2019s site settings, then try again.' : 'Notifications weren\u2019t allowed, so they stay off.' };
  const kr = await fetchImpl(fnUrl(cfg) + '?vapid=1', { headers: { apikey: cfg.key } });
  if (!kr.ok) return { ok: false, why: `The reminder service didn\u2019t answer (${kr.status}).` };
  const { publicKey } = await kr.json();
  const reg = await ownRegistration();
  let sub = await reg.pushManager.getSubscription();
  // A subscription the account no longer has was removed by the reminder service as dead: make a new one.
  if (sub && (await serverHas(sb, sub.endpoint)) === false) sub = await freshSubscription(reg, publicKey, sub);
  if (!sub) sub = await freshSubscription(reg, publicKey, null);
  const r = await save(sb, userId, sub);
  if (r.error) return { ok: false, why: r.error.message };
  // The V1 page subscribed through the root service worker. Remove that copy so each reminder arrives once.
  try { const old = await navigator.serviceWorker.getRegistration('/'); if (old && old.scope !== reg.scope) { const os = await old.pushManager.getSubscription(); if (os) { await sb.from('l27_push_subs').delete().eq('user_id', userId).eq('endpoint', os.endpoint); await os.unsubscribe(); } } } catch { /* nothing to tidy */ }
  return { ok: true, test: await sendTest({ sb, cfg, fetchImpl }) };
}
/** Ask the service to send a test to every device of yours. Returns {devices, sent} or {error}. */
export async function sendTest({ sb, cfg = window.L27_CONFIG, fetchImpl = fetch }) {
  const { data } = await sb.auth.getSession(); const token = data?.session?.access_token;
  if (!token) return { error: 'Sign in again to send a test.' };
  const r = await fetchImpl(fnUrl(cfg), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'test' }) });
  return r.ok ? r.json() : { error: `The reminder service answered ${r.status}.` };
}
/** Today's reminders as the service sees them: {date, devices, reminders:[{at, body}]} or {error}. Sends nothing. */
export async function todayPreview({ sb, cfg = window.L27_CONFIG, fetchImpl = fetch }) {
  const { data } = await sb.auth.getSession(); const token = data?.session?.access_token;
  if (!token) return { error: 'Sign in again to see today\u2019s reminders.' };
  const r = await fetchImpl(fnUrl(cfg), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'preview' }) });
  return r.ok ? r.json() : { error: `The reminder service answered ${r.status}.` };
}
/** Turn notifications off for this device only. */
export async function turnOff({ sb, userId }) {
  if (!supported()) return { ok: true };
  const reg = await ownRegistration(), sub = await reg.pushManager.getSubscription();
  if (sub) { const r = await sb.from('l27_push_subs').delete().eq('user_id', userId).eq('endpoint', sub.endpoint); if (r.error) return { ok: false, why: r.error.message }; await sub.unsubscribe(); }
  setL(WANT, '0');
  return { ok: true };
}
/** Say this device doesn't need notifications, so the warning stops. Changes nothing in the account. */
export function notHere() { setL(WANT, '0'); }
/**
 * This device's notifications as the reminder service sees them, repaired when it can be done without asking.
 * Returns {state} with state one of: 'unsupported', 'unknown' (account not reachable), 'on', 'chosen-off' (you turned
 * them off here), 'blocked', 'off' (never turned on here), 'broken' (wanted, but the service has no working copy).
 * Repair happens only when this device had turned notifications on and the browser still allows them: the dead
 * subscription is replaced by a new one and saved to your own row. It never asks for permission, never sends a test,
 * and tries at most once every 10 minutes.
 */
export async function checkAndRepair(deps) {
  const o = await check(deps), now = deps.now ?? Date.now();
  if (o.state !== 'unknown') setL(LAST, JSON.stringify({ at: now, ...o }));
  return o;
}
/** The last check on this device: {at, state, why?, repaired?} or null. */
export function lastCheck() { try { return JSON.parse(getL(LAST) || 'null'); } catch { return null; } }
async function check({ sb, userId, cfg = window.L27_CONFIG, fetchImpl = fetch, now = Date.now() }) {
  if (!supported()) return { state: 'unsupported' };
  const want = getL(WANT);
  if (want === '0') return { state: 'chosen-off' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  const reg = await ownRegistration(); let sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') {
    const has = await serverHas(sb, sub.endpoint);
    if (has === null) return { state: 'unknown' };
    if (has) { if (want === null) setL(WANT, '1'); return { state: 'on' }; }
  }
  const wanted = want === '1' || (want === null && !!sub);
  if (!wanted) return { state: 'off' };
  if (Notification.permission !== 'granted') return { state: 'broken', why: 'The browser no longer allows notifications here.' };
  if (now - Number(getL(TRIED) || 0) < 10 * 60e3) return { state: 'broken', why: 'A repair was tried a few minutes ago.' };
  setL(TRIED, String(now));
  try {
    // A new subscription the account hasn't seen yet (the browser renewed it) is kept; the one the account had is dead.
    const reuse = sub && getL(SAVED) && getL(SAVED) !== sub.endpoint;
    if (!reuse) {
      const kr = await fetchImpl(fnUrl(cfg) + '?vapid=1', { headers: { apikey: cfg.key } });
      if (!kr.ok) return { state: 'broken', why: `The reminder service didn’t answer (${kr.status}).` };
      sub = await freshSubscription(reg, (await kr.json()).publicKey, sub);
    }
    const r = await save(sb, userId, sub);
    return r.error ? { state: 'broken', why: r.error.message } : { state: 'on', repaired: true };
  } catch (e) { return { state: 'broken', why: e.message || String(e) }; }
}
/** Your devices that get notifications (from your own rows). */
export async function listDevices({ sb }) {
  // Newer status columns first (last_seen_at, then last_ok_at and last_fail_*); an older database gets the shorter list.
  let r;
  for (const cols of ['endpoint, device, updated_at, last_ok_at, last_fail_at, last_fail, last_seen_at, last_opened_at', 'endpoint, device, updated_at, last_ok_at, last_fail_at, last_fail', 'endpoint, device, updated_at']) {
    r = await sb.from('l27_push_subs').select(cols).order('updated_at', { ascending: false }); if (!r.error) break;
  }
  return r.error ? [] : r.data;
}
/** This device's own endpoint in the browser, or null. */
export async function thisEndpoint() { if (!supported()) return null; const sub = await (await ownRegistration()).pushManager.getSubscription(); return sub?.endpoint || null; }
export { keyBytes, deviceName, serverHas };
