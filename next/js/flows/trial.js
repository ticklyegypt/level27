// Private trial: try V3 to V7 on a copy of your own records, on this device only (V8 gate "tried on a copy of your
// real records, on your device only"). It opens with ?trial=1 and keeps its own storage ('l27v2-trial'), never the
// demo's sample data and never your account. Nothing is sent anywhere: no sign-in, no sync, no cloud AI, and the page
// refuses any request that would leave this site. "Delete this copy" removes it from this browser.
import { parseBackup } from '../core/restore.js';
import { boot } from '../core/store.js';
import { esc } from '../ui/dom.js';
import { banner } from '../ui/components.js';
export const PREFIX = 'l27v2-trial', FLAG = 'l27v2:trial-loaded';
export const isTrial = (loc = globalThis.location) => { try { return new URLSearchParams(loc.search).has('trial'); } catch { return false; } };
/** Refuse every request to another site while the trial page is open. */
export function lockNetwork(w = globalThis) {
  const real = w.fetch?.bind(w); if (!real || w.__l27TrialLocked) return; w.__l27TrialLocked = true;
  w.fetch = (u, o) => { const url = new URL(typeof u === 'string' ? u : u.url, w.location.href); return url.origin === w.location.origin ? real(u, o) : Promise.reject(new Error('The private trial sends nothing to other sites.')); };
}
const flag = { get: () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } }, set: v => { try { v ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch { /* private mode */ } } };
/** Remove the trial's storage from this browser: its record store, its stand-in server and its copies. */
export async function deleteTrial(I = globalThis.indexedDB) {
  const names = I.databases ? (await I.databases()).map(d => d.name).filter(n => n?.startsWith(PREFIX)) : [PREFIX, PREFIX + '-server', PREFIX + '-copies'];
  for (const n of names) await new Promise(r => { const q = I.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  flag.set(false); return names.length;
}
/** Start from a backup file's text. Returns {ok} or {ok:false, reason}. Only the V2 backup from the app is taken. */
export async function startFromBackup(text, o = {}) {
  const b = parseBackup(text); if (!b.ok) return b;
  await boot({ prefix: PREFIX, start: b.data, noSeed: true, net: 'online', ...o }); flag.set(true); return { ok: true, counts: b.counts };
}
export async function startTrial(main, onReady) {
  lockNetwork();
  if (flag.get()) { try { await boot({ prefix: PREFIX, noSeed: true, net: 'online' }); onReady(); return; } catch { flag.set(false); } }
  main.innerHTML = `<div class="page-head"><h1>Private trial</h1><p class="sub">Try the newer parts on a copy of your own records</p></div>
    <section class="card"><ul class="sm"><li>Pick the backup file you saved from your account (You &gt; Back up your account).</li><li>The copy stays in this browser only. Nothing is sent: no sign-in, no sync and no cloud AI.</li><li>Changes here never reach your account. Delete this copy in one tap when you're done.</li></ul>
    <label class="field"><span>Backup file</span><input type="file" id="tr-f" accept=".json,application/json"></label><div id="tr-out"></div></section>`;
  main.querySelector('#tr-f').onchange = async e => { const file = e.target.files[0]; if (!file) return; const o = await startFromBackup(await file.text());
    if (!o.ok) { main.querySelector('#tr-out').innerHTML = banner('alert', "This file can't be used", o.reason, '', 'danger'); return; } onReady(); };
}
export const trialBanner = () => banner('lock', 'Private trial on a copy of your records', 'Only in this browser. Nothing is sent, and your account is not changed.', '<button class="btn sm" data-act="trial-delete">Delete this copy</button>', 'info');
export { esc };
