// Demo store for the Phase 2 preview.
// It keeps everything in ONE key of this browser's storage ('l27v2:demo') and never reads or writes anything else:
// no account, no Supabase, no V1 keys, no badges list, no PIN state. Sync is simulated so its states can be designed.
import { seed } from '../demo/seed.js';
const KEY = 'l27v2:demo';
let S = null; const subs = new Set();
export const sync = { state: 'saved', queued: 0, net: 'online', lastSaved: Date.now(), error: null, conflict: null };
export const view = { loading: false, failed: false };

function load() { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.schema === 2) return o; } catch { /* fall through to a fresh seed */ } return seed(); }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { sync.state = 'error'; sync.error = 'This browser is out of storage space.'; } }
export function state() { if (!S) { S = load(); persist(); } return S; }
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach(f => f());

/** Change the demo data. The change is kept at once; the simulated sync then shows Saving, Saved or Waiting. */
export function update(fn, { quiet = false } = {}) {
  fn(state()); persist();
  if (!quiet) {
    if (sync.net === 'offline') { sync.queued++; sync.state = 'offline'; }
    else if (sync.net === 'error') { sync.queued++; sync.state = 'error'; sync.error = sync.error || 'The account could not be reached.'; }
    else { sync.state = 'saving'; clearTimeout(update.t); update.t = setTimeout(() => { sync.state = 'saved'; sync.lastSaved = Date.now(); emit(); }, 700); }
  }
  emit();
}
export function setNet(net) {
  sync.net = net;
  if (net === 'online') { if (sync.queued) { sync.state = 'saving'; emit(); setTimeout(() => { sync.queued = 0; sync.state = 'saved'; sync.error = null; sync.lastSaved = Date.now(); emit(); }, 1200); } else { sync.state = 'saved'; sync.error = null; } }
  else if (net === 'offline') sync.state = 'offline';
  else { sync.state = 'error'; sync.error = 'The account could not be reached.'; }
  emit();
}
export function showConflict() { sync.conflict = { what: "Today's water and prayers", note: 'Your phone and this device both changed today. Both changes were kept.' }; emit(); }
export function clearConflict() { sync.conflict = null; emit(); }
export function setView(patch) { Object.assign(view, patch); emit(); }
export function resetDemo() { S = seed(); persist(); sync.queued = 0; sync.state = 'saved'; sync.net = 'online'; sync.error = null; sync.conflict = null; emit(); }
export function exportDemo() { return JSON.stringify({ app: 'Level 27', kind: 'demo backup', version: 2, saved: new Date().toISOString(), data: state() }, null, 1); }
/** Restore a demo backup after checking it: returns a preview and applies only when confirmed. */
export function checkBackup(text) {
  let o; try { o = JSON.parse(text); } catch { return { ok: false, reason: "This file isn't a Level 27 backup." }; }
  const d = o?.data; if (!d || d.schema !== 2 || typeof d.days !== 'object' || !d.settings) return { ok: false, reason: "This file isn't a Level 27 V2 backup." };
  const count = x => Object.keys(x || {}).length;
  return { ok: true, data: d, saved: o.saved, counts: { days: count(d.days), tasks: count(d.tasks), goals: count(d.goals), months: count(d.months), vision: count(d.vision) } };
}
export function applyBackup(d) { S = d; persist(); update(() => {}, {}); }
