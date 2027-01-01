// Level 27 Google Calendar gateway: a Supabase Edge Function named "l27-calendar". NOT DEPLOYED, NOT CONNECTED.
// Read-only (calendar.events.readonly). Tokens stay on the server, encrypted; the page never sees them.
//   POST {action:'connect'}            (signed in) -> {url}: Google's consent page for read-only calendar access
//   GET  ?code&state                   Google sends you back here; the refresh token is encrypted and saved
//   POST {action:'readChanges', cursor} (signed in) -> {changes, cursor, full}: incremental with Google's sync token
//   POST {action:'status'} / {action:'disconnect'} (signed in)
// Needs, set by you: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (a Google Cloud project in Personal mode), L27_TOKEN_KEY
// (32 random bytes, base64) and the l27_connections table (db/proposals/v4-connections.sql).
import { createClient } from 'npm:@supabase/supabase-js@2';

// ---- core start (plain JavaScript, tested outside Supabase) ----
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
const b64 = u8 => btoa(String.fromCharCode(...u8)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function aesKey(b64key) { return crypto.subtle.importKey('raw', unb64(b64key), 'AES-GCM', false, ['encrypt', 'decrypt']); }
/** Encrypt a token with AES-GCM; a fresh 12-byte nonce each time. Returns "iv.ciphertext" in base64. */
async function seal(b64key, text) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(b64key), new TextEncoder().encode(text))); return b64(iv) + '.' + b64(ct); }
async function unseal(b64key, sealed) { const [iv, ct] = String(sealed).split('.').map(unb64); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(b64key), ct)); }
function authUrl({ clientId, redirectUri, state }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}
/** Keep only what Level 27 needs from a Google event. No attendees, no descriptions, no links. */
function fromGoogle(e) {
  const pick = t => t ? (t.date ? { date: t.date } : { dateTime: t.dateTime }) : undefined;
  return { id: e.id, status: e.status, summary: String(e.summary || 'Busy').slice(0, 120), start: pick(e.start), end: pick(e.end), recurrence: (e.recurrence || []).filter(r => /^(RRULE|EXDATE):/.test(r)), recurringEventId: e.recurringEventId, originalStartTime: pick(e.originalStartTime), updated: e.updated };
}
/**
 * Read changes from Google. With a sync token: only what changed since. Without one, or when Google says the token
 * expired (410): everything again (full = true). Pages are followed to the end. getPage(params) -> Google's JSON.
 */
async function readChanges(getPage, cursor) {
  let full = !cursor, params = cursor ? { syncToken: cursor } : { singleEvents: 'false', maxResults: '250' }, items = [], next;
  for (let guard = 0; guard < 50; guard++) {
    let page;
    try { page = await getPage(params); }
    catch (e) { if (e.status === 410 && !full) { full = true; items = []; params = { singleEvents: 'false', maxResults: '250' }; continue; } throw e; }
    items.push(...(page.items || []));
    if (page.nextPageToken) { params = { ...params, pageToken: page.nextPageToken }; delete params.syncToken; if (cursor && !full) params.syncToken = cursor; continue; }
    next = page.nextSyncToken; break;
  }
  return { full, cursor: next, changes: items.map(e => ({ externalId: e.id, kind: 'event', data: fromGoogle(e), deleted: e.status === 'cancelled' })) };
}
// ---- core end ----

function adminKey() { try { const j = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); if (j.default) return j.default; } catch (_) { /* fall back */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''; }
const env = (k: string) => Deno.env.get(k) || '';
const db = createClient(env('SUPABASE_URL'), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
const ORIGIN = 'https://level27.ticklyegypt.com', SELF = env('SUPABASE_URL') + '/functions/v1/l27-calendar';
const CORS = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Vary': 'Origin' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
async function userOf(req: Request) { const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''); const u = await db.auth.getUser(t); return u.error ? null : u.data.user; }
async function accessToken(uid: string) {
  const r = await db.from('l27_connections').select('token_sealed').eq('user_id', uid).eq('connector', 'google-calendar').maybeSingle();
  if (r.error || !r.data?.token_sealed) throw Object.assign(new Error('Not connected.'), { status: 401 });
  const refresh = await unseal(env('L27_TOKEN_KEY'), r.data.token_sealed);
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), refresh_token: refresh, grant_type: 'refresh_token' }) });
  if (!t.ok) { await db.from('l27_connections').update({ status: 'revoked' }).eq('user_id', uid).eq('connector', 'google-calendar'); throw Object.assign(new Error('Access was taken back.'), { status: 401 }); }
  return (await t.json()).access_token;
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && url.searchParams.has('code')) {
      const state = url.searchParams.get('state') || '', s = await db.from('l27_connect_states').delete().eq('state', state).gt('expires_at', new Date().toISOString()).select('user_id').maybeSingle();
      if (!s.data) return new Response('This link ran out. Start again from Level 27.', { status: 400 });
      const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: url.searchParams.get('code')!, client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), redirect_uri: SELF, grant_type: 'authorization_code' }) });
      const j = await t.json(); if (!t.ok || !j.refresh_token || !String(j.scope || '').split(' ').includes(SCOPE)) return new Response('Google did not give read-only calendar access. Nothing was saved.', { status: 400 });
      await db.from('l27_connections').upsert({ user_id: s.data.user_id, connector: 'google-calendar', status: 'connected', scopes: [SCOPE], token_sealed: await seal(env('L27_TOKEN_KEY'), j.refresh_token), cursor: null, updated_at: new Date().toISOString() });
      return Response.redirect(ORIGIN + '/next/live.html#/connect', 302);
    }
    if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
    const user = await userOf(req); if (!user) return json({ error: 'Sign in again.' }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === 'connect') { const state = crypto.randomUUID(); await db.from('l27_connect_states').insert({ state, user_id: user.id, expires_at: new Date(Date.now() + 10 * 60e3).toISOString() }); return json({ url: authUrl({ clientId: env('GOOGLE_CLIENT_ID'), redirectUri: SELF, state }) }); }
    if (body.action === 'status') { const r = await db.from('l27_connections').select('status, scopes, updated_at').eq('user_id', user.id).eq('connector', 'google-calendar').maybeSingle(); return json(r.data || { status: 'off' }); }
    if (body.action === 'disconnect') {
      const r = await db.from('l27_connections').select('token_sealed').eq('user_id', user.id).eq('connector', 'google-calendar').maybeSingle();
      if (r.data?.token_sealed) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: await unseal(env('L27_TOKEN_KEY'), r.data.token_sealed) }) }).catch(() => {});
      await db.from('l27_connections').delete().eq('user_id', user.id).eq('connector', 'google-calendar'); return json({ ok: true });
    }
    if (body.action === 'readChanges') {
      const at = await accessToken(user.id);
      const getPage = async (p: Record<string, string>) => { const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + new URLSearchParams(p), { headers: { Authorization: 'Bearer ' + at } }); if (!r.ok) throw Object.assign(new Error('Google answered ' + r.status), { status: r.status }); return r.json(); };
      return json(await readChanges(getPage, typeof body.cursor === 'string' ? body.cursor : null));
    }
    return json({ error: 'Not found.' }, 404);
  } catch (e) {
    const status = (e as any).status === 401 ? 401 : 500; console.log('calendar error', status); // no tokens or event text in logs
    return json({ error: status === 401 ? 'Access was taken back. Connect again.' : 'Calendar failed. Try again.' }, status);
  }
});
