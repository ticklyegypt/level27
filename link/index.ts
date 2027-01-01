// Level 27 device linking: a Supabase Edge Function named "l27-link". NOT DEPLOYED: it needs your yes.
// The database half is already live (Part A: l27_link_request / l27_link_approve / l27_link_redeem).
//   POST {"action":"redeem","secret":"<64 hex>"}  -> {pending:true} until a signed-in device approves the code,
//        then once: {token_hash} for the new device to finish signing in with verifyOtp. The secret works once.
// The new device asks for its code itself (l27_link_request is open to signed-out devices), and the signed-in
// device approves it (l27_link_approve). No password or code is ever stored: only fingerprints.
import { createClient } from 'npm:@supabase/supabase-js@2';

// ---- core start (plain JavaScript, tested outside Supabase) ----
const HEX64 = /^[0-9a-f]{64}$/;
/** Finish a link. deps: {redeem(secret) -> uuid|null, emailOf(uuid) -> string|null, magic(email) -> token_hash}. */
async function finishLink(body, deps) {
  const secret = String(body?.secret || '');
  if (!HEX64.test(secret)) return { status: 400, body: { error: 'Bad request.' } };
  const who = await deps.redeem(secret);
  if (!who) return { status: 200, body: { pending: true } };
  const email = await deps.emailOf(who);
  if (!email) return { status: 409, body: { error: 'This account has no email to sign in with.' } };
  return { status: 200, body: { token_hash: await deps.magic(email) } };
}
// ---- core end ----

function adminKey() { try { const j = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); if (j.default) return j.default; } catch (_) { /* fall back */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''; }
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
const ORIGIN = 'https://level27.ticklyegypt.com';
const CORS = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const deps = {
  redeem: async (secret: string) => { const r = await db.rpc('l27_link_redeem', { p_secret: secret }); if (r.error) throw r.error; return r.data as string | null; },
  emailOf: async (id: string) => { const r = await db.auth.admin.getUserById(id); if (r.error) throw r.error; return r.data.user?.email ?? null; },
  // A one-time sign-in made on the server and handed only to the device that holds the approved secret.
  magic: async (email: string) => { const r = await db.auth.admin.generateLink({ type: 'magiclink', email }); if (r.error) throw r.error; return r.data.properties.hashed_token; }
};
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action !== 'redeem') return json({ error: 'Not found.' }, 404);
    const out = await finishLink(body, deps);
    return json(out.body, out.status);
  } catch (e) {
    console.log('link error', String((e as any)?.message || e).slice(0, 200)); // no secrets or emails in the log
    return json({ error: 'Linking failed. Try again.' }, 500);
  }
});
