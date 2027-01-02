// Device linking and device safety for the account (V2). The new device makes a long random secret and sends only
// its fingerprint; it shows a 6-digit code; a device that's already signed in approves that code; the new device
// then trades its secret, once, for a sign-in from the l27-link server function. Codes last 5 minutes.
// Also here: end every other session, and change the password (typed by you, in the app; never stored by Level 27).
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256hex = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const newSecret = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** New device: ask for a code. Returns {secret, code, expiresAt}. The secret never leaves this device until redeem. */
export async function requestCode(sb, secret = newSecret()) {
  const r = await sb.rpc('l27_link_request', { p_secret_hash: await sha256hex(secret) });
  if (r.error) throw new Error(/too many/.test(r.error.message) ? 'Too many codes are waiting. Try again in a few minutes.' : 'Could not get a code. Try again.');
  const row = Array.isArray(r.data) ? r.data[0] : r.data;
  return { secret, code: row.code, expiresAt: Date.parse(row.expires_at) };
}
/**
 * New device: wait for approval, then sign in. Calls the server every `every` ms until approved, expired or stopped.
 * deps: {fetchImpl, cfg, sleep, now}. Returns {ok} or {ok:false, why}.
 */
export async function waitAndSignIn(sb, { secret, expiresAt }, { signal, fetchImpl = fetch, cfg = window.L27_CONFIG, every = 3000, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now } = {}) {
  while (now() < expiresAt) {
    if (signal?.aborted) return { ok: false, why: 'Stopped.' };
    const res = await fetchImpl(cfg.url + '/functions/v1/l27-link', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', apikey: cfg.key }, body: JSON.stringify({ action: 'redeem', secret }) }).catch(() => null);
    if (res && res.ok) {
      const j = await res.json();
      if (j.token_hash) {
        let v = await sb.auth.verifyOtp({ type: 'email', token_hash: j.token_hash });
        if (v.error) v = await sb.auth.verifyOtp({ type: 'magiclink', token_hash: j.token_hash });
        return v.error ? { ok: false, why: 'The sign-in couldn\u2019t be finished. Ask for a new code.' } : { ok: true, session: v.data.session };
      }
    } else if (res && res.status === 400) return { ok: false, why: 'Something went wrong. Ask for a new code.' };
    await sleep(every);
  }
  return { ok: false, why: 'The code ran out. Ask for a new one.' };
}
/** Signed-in device: approve the code shown on the new device. Returns 'approved' | 'wrong code' | a message. */
export async function approveCode(sb, code) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return 'Type the 6 digits shown on the new device.';
  const r = await sb.rpc('l27_link_approve', { p_code: c });
  if (r.error) return /too many/.test(r.error.message) ? 'Too many wrong codes. Wait 15 minutes, then try again.' : 'Could not approve. Try again.';
  return r.data;
}
/** End every session except this one. Other devices go to the sign-in screen at their next refresh. */
export async function signOutOthers(sb) { const r = await sb.auth.signOut({ scope: 'others' }); return r.error ? { ok: false, why: r.error.message } : { ok: true }; }
/** Change the password. Checked here only for length and match; Supabase applies its own rules too. */
export async function changePassword(sb, pw, again) {
  if (String(pw).length < 12) return { ok: false, why: 'Use at least 12 characters.' };
  if (pw !== again) return { ok: false, why: 'The two passwords don\u2019t match.' };
  const r = await sb.auth.updateUser({ password: pw });
  return r.error ? { ok: false, why: r.error.message } : { ok: true };
}
