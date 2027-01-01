// Restore with a preview. A backup is compared with what's here record by record, and only the records you pick are
// put back. A record changed here after the backup was made counts as a newer change: it is never picked for you,
// and it's only replaced if you tick it yourself. Records that exist only here are kept. Nothing is deleted.
import { toRecords, keyOf } from './records.js';

/** Read a backup file. Accepts the V2 preview backup ({ data: state }) and checks its shape before anything else. */
export function parseBackup(text) {
  let o; try { o = JSON.parse(text); } catch { return { ok: false, reason: "This file isn't a Level 27 backup." }; }
  const d = o?.data; if (!d || d.schema !== 2 || typeof d.days !== 'object' || !d.settings) return { ok: false, reason: "This file isn't a Level 27 V2 backup." };
  const saved = Date.parse(o.saved || ''); if (!Number.isFinite(saved)) return { ok: false, reason: "This backup has no date, so newer changes can't be told apart. It wasn't used." };
  const count = x => Object.keys(x || {}).length;
  return { ok: true, data: d, saved, counts: { days: count(d.days), tasks: count(d.tasks), projects: count(d.projects), goals: count(d.goals), months: count(d.months), vision: count(d.vision) } };
}

/** Field names that differ between two records, and a short text for each side. */
export function fieldDiff(a, b) {
  const out = []; a = a || {}; b = b || {};
  for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[f]) === JSON.stringify(b[f])) continue;
    const short = v => v === undefined ? 'empty' : (typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 80);
    out.push({ field: f, here: short(a[f]), backup: short(b[f]) });
  }
  return out;
}

/**
 * Compare a backup with the current data.
 * times: key -> when that record last changed here (ms). A record with a change that hasn't reached the account yet
 * counts as changed now. Returns rows sorted with the ones that need a look first.
 * status: 'missing' (in the backup, not here), 'older' (differs, last changed here before the backup),
 * 'newer' (differs, changed here after the backup), 'unknown' (differs, no time known), 'same', 'extra' (only here).
 */
export function compare(backupS, currentS, times, savedAt) {
  const B = toRecords(backupS), C = toRecords(currentS), rows = [];
  for (const [k, r] of B) {
    const here = C.get(k), at = times.get(k);
    if (!here) { rows.push({ key: k, col: r.col, id: r.id, status: 'missing', fields: fieldDiff(undefined, r.data), at: null }); continue; }
    const f = fieldDiff(here.data, r.data);
    if (!f.length) { rows.push({ key: k, col: r.col, id: r.id, status: 'same', fields: [], at }); continue; }
    rows.push({ key: k, col: r.col, id: r.id, status: at == null ? 'unknown' : at > savedAt ? 'newer' : 'older', fields: f, at });
  }
  for (const [k, r] of C) if (!B.has(k)) rows.push({ key: k, col: r.col, id: r.id, status: 'extra', fields: [], at: times.get(k) ?? null });
  const order = { missing: 0, older: 1, unknown: 2, newer: 3, extra: 4, same: 5 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || a.key.localeCompare(b.key));
}
/** Records that can be picked: everything that differs or is missing. 'extra' and 'same' can't be picked. */
export const pickable = r => ['missing', 'older', 'unknown', 'newer'].includes(r.status);
/** The records to write: only the picked keys, and a 'newer' one only if it's also in allowNewer. */
export function selection(rows, backupS, picked, allowNewer = new Set()) {
  const B = toRecords(backupS), out = [], skipped = [];
  for (const r of rows) {
    if (!picked.has(r.key) || !pickable(r)) continue;
    if (r.status === 'newer' && !allowNewer.has(r.key)) { skipped.push(r.key); continue; }
    out.push(B.get(r.key));
  }
  return { records: out, skipped };
}
export { keyOf };
