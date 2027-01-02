// Notifications for the account (V2). Turning them on asks the browser, subscribes this device with the reminder
// service's public key and saves the subscription to your own row in l27_push_subs (row security: yours only).
// Nothing here runs in the demo. The reminder service itself is push/index.ts (l27-push).
const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
const fnUrl = cfg => (cfg?.url || '') + '/functions/v1/l27-push';
function keyBytes(b64) { const s = b64.replace(/-/g, '+').replace(/_/g, '/'), pad = '='.repeat((4 - s.length % 4) % 4), raw = atob(s + pad); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
function deviceName(ua = navigator.userAgent) { const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Device', br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'browser'; return `${br} on ${os}`; }
async function ownRegistration() { return navigator.serviceWorker.ready; }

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
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  const j = sub.toJSON();
  const r = await sb.from('l27_push_subs').upsert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName(), updated_at: new Date().toISOString() });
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
  return { ok: true };
}
/** Your devices that get notifications (from your own rows). */
export async function listDevices({ sb }) { const r = await sb.from('l27_push_subs').select('endpoint, device, updated_at').order('updated_at', { ascending: false }); return r.error ? [] : r.data; }
export { keyBytes, deviceName };
