// Level 27 reminders: a Supabase Edge Function named "l27-push".
// It keeps its own web push keys in the database, so no secret has to be pasted anywhere.
//   GET  ?vapid=1                -> the public key a browser needs to subscribe
//   POST {"action":"tick"}       -> sends the reminders that are due now (run every 5 minutes by pg_cron)
//   POST {"action":"test"} + the signed-in user's token -> sends a test to that user's devices
//   POST {"action":"preview"} + the signed-in user's token -> today's reminders for that user, with times. Sends nothing, saves nothing.
//   POST {"action":"receipt", kind: "shown"|"opened", endpoint, rid} -> from a device's service worker after it showed a
//        notification, or after you tapped it. Saves only the time, on that device's own row, only for the latest
//        notification sent to that device, within 24 hours, and each step only once.
import { createClient } from 'npm:@supabase/supabase-js@2';

// ---- core start (plain JavaScript, tested outside Supabase) ----
const te = new TextEncoder();
const b64e = (buf) => { let s = ''; for (const c of new Uint8Array(buf)) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const b64d = (str) => { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const s = atob(str); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
const cat = (...xs) => { const n = xs.reduce((a, x) => a + x.length, 0); const o = new Uint8Array(n); let i = 0; for (const x of xs) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) { const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)); }

async function makeVapid() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { publicKey: b64e(await crypto.subtle.exportKey('raw', kp.publicKey)), privateJwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
}
async function vapidAuth(endpoint, keys, subject) {
  const enc = (o) => b64e(te.encode(JSON.stringify(o)));
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject });
  const jwk = { ...keys.privateJwk }; delete jwk.key_ops; delete jwk.ext;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(unsigned));
  return `vapid t=${unsigned}.${b64e(sig)}, k=${keys.publicKey}`;
}
// RFC 8291 message encryption (aes128gcm)
async function encryptPush(sub, text) {
  const ua = b64d(sub.p256dh), auth = b64d(sub.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), cat(te.encode('WebPush: info\0'), ua, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
async function sendPush(sub, payload, keys, subject) {
  const body = await encryptPush(sub, JSON.stringify(payload));
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high', Authorization: await vapidAuth(sub.endpoint, keys, subject) } });
  await r.body?.cancel?.();
  return r.status;
}

// Prayer times, Egyptian General Authority method (same as the app)
const CITIES = { 'Cairo': [30.0444, 31.2357], 'New Cairo': [30.03, 31.47], 'Sherouk City': [30.1266, 31.605], 'Nasr City': [30.0561, 31.3301], 'Giza': [30.0131, 31.2089], '6th of October': [29.9285, 30.9188], 'Alexandria': [31.2001, 29.9187] };
const R = Math.PI / 180, sn = (d) => Math.sin(d * R), cs = (d) => Math.cos(d * R), tn = (d) => Math.tan(d * R), asn = (x) => Math.asin(x) / R, acs = (x) => Math.acos(x) / R, at2 = (y, x) => Math.atan2(y, x) / R, act = (x) => Math.atan(1 / x) / R, fa = (a) => ((a % 360) + 360) % 360, fh = (h) => ((h % 24) + 24) % 24;
function cairoOff(d) { try { const s = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'shortOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName').value; const m = s.match(/GMT([+-]\d+)/); return m ? +m[1] : 2; } catch (e) { return 2; } }
function prayers(cityName, s) {
  const [lat, lng] = CITIES[cityName] || CITIES['Cairo']; const [y, m, d] = s.split('-').map(Number);
  let Y = y, M = m; if (M <= 2) { Y--; M += 12; } const A = Math.floor(Y / 100), B = 2 - A + Math.floor(A / 4); const jd0 = Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + d + B - 1524.5 - lng / 360;
  const sun = (t) => { const D = jd0 + t - 2451545, g = fa(357.529 + 0.98560028 * D), q = fa(280.459 + 0.98564736 * D), L = fa(q + 1.915 * sn(g) + 0.02 * sn(2 * g)), e = 23.439 - 0.00000036 * D, RA = at2(cs(e) * sn(L), cs(L)) / 15; return { decl: asn(sn(e) * sn(L)), eqt: q / 15 - fh(RA) }; };
  const mid = (t) => fh(12 - sun(t).eqt);
  const ang = (a, t, ccw) => { const so = sun(t), n = mid(t), x = acs((-sn(a) - sn(so.decl) * sn(lat)) / (cs(so.decl) * cs(lat))) / 15; return n + (ccw ? -x : x); };
  const asr = (t) => { const so = sun(t); return ang(-act(1 + tn(Math.abs(lat - so.decl))), t); };
  const tz = cairoOff(new Date(Date.UTC(y, m - 1, d, 10)));
  const raw = { Fajr: ang(19.5, 5 / 24, true), Dhuhr: mid(0.5) + 1 / 60, Asr: asr(13 / 24), Maghrib: ang(0.833, 0.75), Isha: ang(17.5, 0.75) };
  const o = {}; for (const k in raw) o[k] = Math.round(fh(raw[k] + tz - lng / 15) * 60); return o;
}
const pad = (n) => String(n).padStart(2, '0');
const hm = (m) => { let h = Math.floor(m / 60) % 24; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad(m % 60) + ' ' + ap; };
function cairoNow(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`; const [y, m, dd] = date.split('-').map(Number);
  return { date, mins: (+p.hour % 24) * 60 + +p.minute, dow: new Date(Date.UTC(y, m - 1, dd)).getUTCDay() };
}
// What is due for one person right now. WINDOW minutes of slack covers a late or missed run.
const WINDOW = 15;
const toMin = (hhmm, dflt) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '')); return m ? +m[1] * 60 + +m[2] : dflt; };
// V1 stored each reminder as true/false; V2 stores {on, at, day, before}. Both are read here, so neither app's
// settings are misread: a V2 reminder turned off stays off, and its chosen time is used.
function remOn(st, k, dflt = true) { const r = (st.reminders || {})[k]; if (r === false) return false; if (r && typeof r === 'object') return r.on !== false; return r === true ? true : dflt; }
const remAt = (st, k, dflt) => { const r = (st.reminders || {})[k]; return r && typeof r === 'object' ? toMin(r.at, dflt) : dflt; };
function dueFor(docs, now) {
  const st = docs.settings; if (!st) return [];
  const T = now.date, mk = T.slice(0, 7), day = docs.days[T] || {}, dom = +T.slice(8);
  const out = []; const add = (key, at, body, tag, url = './') => { if (at != null && at <= now.mins && now.mins - at < WINDOW) out.push({ key, payload: { title: 'Level 27', body, tag, url } }); };
  if (remOn(st, 'check') && !day.checked) { const at = remAt(st, 'check', 18 * 60); add(`check:${T}`, at, `Your evening check-in is open (${hm(at)}). Two to fifteen minutes, then you're done for today.`, 'check'); }
  const rv = (st.reminders || {}).review, rvDay = rv && typeof rv === 'object' && Number.isInteger(rv.day) ? rv.day : 5;
  if (remOn(st, 'review') && now.dow === rvDay && !day.review) add(`review:${T}`, remAt(st, 'review', 16 * 60), 'Friday check-in time. About 15 minutes, and your tree grows a branch.', 'review');
  if (remOn(st, 'prayers')) { const p = prayers(st.city, T); for (const k in p) add(`p:${T}:${k}`, p[k], `It's time for ${k} (${hm(p[k])}).`, 'prayer'); }
  if (remOn(st, 'month') && T.endsWith('-01') && !docs.months[mk]) add(`month:${mk}`, remAt(st, 'month', 10 * 60), 'New month. Tell Level 27 how much money you have, so it can count what\'s left each day.', 'month');
  if (remOn(st, 'ice')) for (const [id, x] of Object.entries(docs.ice || {})) if (x && x.status === 'wait' && x.until === T) add(`ice:${id}`, remAt(st, 'ice', 10 * 60), `Your wait on ${String(x.name || 'something').slice(0, 60)} is over. Still want it?`, 'ice:' + id);
  // Payments (V2): a plan running this month, not marked paid yet, on its due day or the set number of days before.
  if (remOn(st, 'payments', false)) { const before = Math.max(0, Math.min(7, +((st.reminders || {}).payments?.before) || 0)), paid = docs.months[mk]?.paid || {};
    for (const d of st.debts || []) if (d && d.id && !paid[d.id] && (!d.start || d.start <= mk) && (!d.end || d.end >= mk) && Number.isInteger(+d.dueDay) && +d.dueDay - before === dom)
      add(`pay:${mk}:${d.id}`, remAt(st, 'payments', 10 * 60), `${String(d.name || 'A payment').slice(0, 60)} is due ${before ? `in ${before} day${before === 1 ? '' : 's'}` : 'today'}.`, 'pay:' + d.id); }
  // Task reminders (V2): an open task with a reminder time, on its reminder day, or else on its due day.
  // Not for a task that is done, let go, archived or deleted (the app also clears the reminder time of those last two).
  for (const [id, t] of Object.entries(docs.tasks || {})) {
    if (!t || t.done || t.dropped || t.deleted || t.archived || !t.reminder) continue; // deleted or archived in the app: never a reminder
    const onDay = t.remindOn ? t.remindOn === T : t.date === T; if (!onDay) continue;
    add(`task:${T}:${id}`, toMin(t.reminder, null), `Reminder: ${String(t.title || 'a task').slice(0, 80)}`, 'task:' + id);
  }
  return out;
}
// Today's plan for one person, exactly as the 5-minute runs would find it, with nothing sent or saved.
// Each reminder is listed once, at the first run that would send it.
function scheduleFor(docs, date, dow) {
  const seen = new Map();
  for (let mins = 0; mins < 24 * 60; mins += 5) for (const d of dueFor(docs, { date, mins, dow })) if (!seen.has(d.key)) seen.set(d.key, { at: hm(mins), body: d.payload.body, tag: d.payload.tag });
  return [...seen.values()];
}
// ---- core end ----

const SUBJECT = 'https://level27.ticklyegypt.com/';
function adminKey() { try { const j = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); if (j.default) return j.default; } catch (_) { /* fall back */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''; }
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

let KEYS: any = null;
async function keys() {
  if (KEYS) return KEYS;
  let r = await db.from('l27_push_keys').select('public_key, private_jwk').eq('id', 1).maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) {
    const k = await makeVapid();
    const ins = await db.from('l27_push_keys').insert({ id: 1, public_key: k.publicKey, private_jwk: k.privateJwk });
    if (ins.error && ins.error.code !== '23505') throw ins.error;
    r = await db.from('l27_push_keys').select('public_key, private_jwk').eq('id', 1).single();
    if (r.error) throw r.error;
  }
  return (KEYS = { publicKey: r.data.public_key, privateJwk: r.data.private_jwk });
}
// Each device's last delivery and last failure, shown in the app's Reminders. Only a status number is kept.
// Before the three columns exist this only logs, so sending never depends on it.
async function mark(s: any, cols: any) {
  try { const r = await db.from('l27_push_subs').update(cols).eq('user_id', s.user_id).eq('endpoint', s.endpoint); if (r.error) console.log('status not saved', r.error.message); } catch (e) { console.log('status not saved', String(e)); }
}
// Where a device's service worker says "shown". Only this function's own address, from the project's settings.
const ACK = (Deno.env.get('SUPABASE_URL') || '') + '/functions/v1/l27-push';
const newRid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
async function deliver(subs: any[], payload: unknown) {
  const k = await keys(); let sent = 0;
  for (const s of subs) {
    try {
      // A new one-time id for each device and send, so a "shown" answer can only be for this notification.
      const rid = newRid();
      const status = await sendPush(s, { ...(payload as any), rid, ack: ACK }, k, SUBJECT);
      if (status === 404 || status === 410) await db.from('l27_push_subs').delete().eq('user_id', s.user_id).eq('endpoint', s.endpoint);
      else if (status < 300) { sent++; await mark(s, { last_ok_at: new Date().toISOString(), last_rid: rid, last_rid_at: new Date().toISOString(), rid_state: 'sent' }); }
      else { console.log('push refused', status, new URL(s.endpoint).host); await mark(s, { last_fail_at: new Date().toISOString(), last_fail: String(status) }); }
    } catch (e) { console.log('push failed', String(e)); await mark(s, { last_fail_at: new Date().toISOString(), last_fail: 'error' }); }
  }
  return sent;
}
async function readDocs(uid: string, now: any) {
  const r = await db.from('l27_docs').select('col, id, data').eq('user_id', uid).is('deleted_at', null)
    .or(`col.eq.settings,col.eq.ice,and(col.eq.days,id.eq.${now.date}),and(col.eq.months,id.eq.${now.date.slice(0, 7)})`);
  if (r.error) { console.log('read failed', r.error.message); return null; }
  // Only tasks that carry a reminder time are read, so the whole task list never leaves the database.
  const tr = await db.from('l27_docs').select('id, data').eq('user_id', uid).eq('col', 'tasks').is('deleted_at', null).not('data->>reminder', 'is', null);
  if (tr.error) console.log('task read failed', tr.error.message);
  const docs: any = { settings: null, days: {}, ice: {}, months: {}, tasks: {} };
  for (const row of r.data) { if (row.col === 'settings') docs.settings = row.data; else if (docs[row.col]) docs[row.col][row.id] = row.data; }
  for (const row of tr.data || []) docs.tasks[row.id] = row.data;
  return docs;
}
async function tick() {
  const now = cairoNow(new Date());
  const subs = await db.from('l27_push_subs').select('*');
  if (subs.error) throw subs.error;
  const byUser = new Map<string, any[]>();
  for (const s of subs.data) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  let sent = 0, released = 0;
  for (const [uid, list] of byUser) {
    const docs = await readDocs(uid, now); if (!docs) continue;
    for (const d of dueFor(docs, now)) {
      const claim = await db.from('l27_push_sent').insert({ user_id: uid, key: d.key });
      if (claim.error) { if (claim.error.code !== '23505') console.log('claim failed', claim.error.message); continue; }
      const got = await deliver(list, d.payload);
      sent += got;
      // No device took this reminder (every one was gone or failed): free its claim, so a later run in the
      // 15-minute window sends it once a device is back, instead of marking it sent when it never arrived.
      if (got === 0) { const rel = await db.from('l27_push_sent').delete().eq('user_id', uid).eq('key', d.key); if (rel.error) console.log('release failed', rel.error.message); else released++; }
    }
  }
  if (now.mins < 5) await db.from('l27_push_sent').delete().lt('sent_at', new Date(Date.now() - 40 * 864e5).toISOString());
  if (now.mins < 5) await tidyReceipts();
  return { ok: true, users: byUser.size, sent, released, at: `${now.date} ${hm(now.mins)}` };
}
async function signedIn(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const u = await db.auth.getUser(token);
  return u.error || !u.data.user ? null : u.data.user;
}
// Read-only: what today's runs would send this person. It reads only their own records and writes nothing,
// so it can be tried on the real account before the 5-minute runs use this code.
async function preview(req: Request) {
  const user = await signedIn(req); if (!user) return json({ error: 'Please sign in again.' }, 401);
  const now = cairoNow(new Date()), docs = await readDocs(user.id, now);
  if (!docs) return json({ error: 'Could not read your records.' }, 500);
  const subs = await db.from('l27_push_subs').select('endpoint').eq('user_id', user.id);
  return json({ ok: true, date: now.date, devices: subs.data?.length ?? 0, reminders: scheduleFor(docs, now.date, now.dow) });
}
async function test(req: Request) {
  const user = await signedIn(req);
  if (!user) return json({ error: 'Please sign in again.' }, 401);
  const u = { data: { user } };
  const subs = await db.from('l27_push_subs').select('*').eq('user_id', u.data.user.id);
  if (subs.error) throw subs.error;
  const sent = await deliver(subs.data, { title: 'Level 27', body: 'Reminders are on for this device.', tag: 'test', url: './' });
  return json({ ok: true, devices: subs.data.length, sent });
}

// No sign-in: a service worker has none. The one-time id is the proof: 128 random bits, made for one notification to
// one device, replaced by the next send, valid 24 hours, and each step (shown, opened) counts once. A wrong, old,
// expired or repeated id changes nothing, and the answer is the same either way, so it tells a caller nothing.
// Receipts never touch the sent-reminder log, so a lost or failed receipt can never cause a second send.
const RECEIPT_HOURS = 24;
async function receipt(body: any, now = Date.now()) {
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '', rid = typeof body.rid === 'string' ? body.rid : '', kind = body.kind;
  if (!/^[0-9a-f]{32}$/.test(rid) || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || (kind !== 'shown' && kind !== 'opened')) return { ok: true };
  const at = new Date(now).toISOString(), since = new Date(now - RECEIPT_HOURS * 36e5).toISOString();
  const cols = kind === 'shown' ? { rid_state: 'shown', last_seen_at: at } : { rid_state: 'opened', last_opened_at: at };
  const from = kind === 'shown' ? ['sent'] : ['sent', 'shown'];
  const r = await db.from('l27_push_subs').update(cols).eq('endpoint', endpoint).eq('last_rid', rid).in('rid_state', from).gt('last_rid_at', since);
  if (r.error) console.log('receipt not saved', r.error.message);
  return { ok: true };
}
// Once a day: forget one-time ids older than 24 hours, so none is kept longer than it can be used.
async function tidyReceipts(now = Date.now()) {
  const r = await db.from('l27_push_subs').update({ last_rid: null, last_rid_at: null, rid_state: null }).lt('last_rid_at', new Date(now - RECEIPT_HOURS * 36e5).toISOString());
  if (r.error) console.log('receipt tidy failed', r.error.message);
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.searchParams.has('vapid')) return json({ publicKey: (await keys()).publicKey });
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    if (body.action === 'tick') {
      // Optional: once L27_CRON_SECRET is set for this function (and sent by the cron job), other callers can't start a run.
      const secret = Deno.env.get('L27_CRON_SECRET');
      if (secret && req.headers.get('x-l27-cron') !== secret) return json({ error: 'Not allowed.' }, 403);
      return json(await tick());
    }
    if (body.action === 'test') return await test(req);
    if (body.action === 'preview') return await preview(req);
    if (body.action === 'receipt') return json(await receipt(body));
    return json({ ok: true, name: 'l27-push' });
  } catch (e) {
    console.log('error', String((e as any)?.message || e));
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
