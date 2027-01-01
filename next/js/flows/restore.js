// Restore with a preview: pick the records to put back. Nothing happens until you press Restore, a full copy of what's
// here now is kept first (and downloaded), records changed here after the backup are never picked for you, and
// records that exist only here are kept. The restore itself can be undone from the copy.
import { restorePreview, restoreSelected, copies, exportDemo } from '../core/store.js';
import { esc } from '../ui/dom.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { banner } from '../ui/components.js';
import { pickable } from '../core/restore.js';
const WHAT = { days: 'Day', tasks: 'Task', projects: 'Project', goals: 'Savings goal', months: 'Month', vision: 'Vision', ice: 'Ice box', career: 'Career step', weeks: 'Week plan', settings: 'Settings', meta: 'List' };
const STATUS = { missing: ['Missing here', 'warn', 'In the backup but not on this device.'], older: ['Different', 'info', 'Last changed here before the backup was made.'], unknown: ['Different', 'info', 'No change time known here.'], newer: ['Changed after the backup', 'danger', 'Changed here after the backup was made, so it\u2019s probably the newer version.'], extra: ['Only here', '', 'Made after the backup. It stays.'], same: ['Same', 'ok', ''] };
const when = ms => new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
export function download(text, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
export function openRestore() {
  openSheet({ title: 'Restore from a backup', wide: true, body: `<p class="sm">Pick a Level 27 V2 backup file. You'll see every record that differs and choose which ones to put back. Nothing changes until you press Restore.</p><input type="file" accept="application/json,.json" id="rs-f" class="input" style="margin-top:10px" aria-label="Backup file"><div id="rs-out" style="margin-top:12px"></div>`,
    init: s => { s.querySelector('#rs-f').onchange = async e => { const file = e.target.files[0]; if (!file) return; const text = await file.text(), b = await restorePreview(text), out = s.querySelector('#rs-out');
      if (!b.ok) { out.innerHTML = banner('alert', "This file can't be used", b.reason, '', 'danger'); return; }
      const picked = new Set(), allow = new Set(), rows = b.rows, can = rows.filter(pickable), same = rows.filter(r => r.status === 'same').length, extra = rows.filter(r => r.status === 'extra').length;
      const name = r => { const d = b.data[r.col]?.[r.id]; return `${WHAT[r.col] || r.col} · ${esc(d?.title || d?.name || d?.label || r.id)}`; };
      const draw = () => { out.innerHTML = `${banner('info', 'Backup checked', `Made ${when(b.saved)}. ${can.length} record${can.length === 1 ? '' : 's'} differ, ${same} are the same, ${extra} exist only here and stay.`, '', 'ok')}
        ${can.length ? `<div class="row" style="gap:6px;margin:10px 0"><button class="btn sm" data-all="safe">Pick all missing and older</button><button class="btn ghost sm" data-all="none">Pick none</button></div>
        <div class="list">${can.map(r => { const [l, cls, why] = STATUS[r.status]; return `<div class="item" style="align-items:flex-start"><input type="checkbox" data-k="${esc(r.key)}" ${picked.has(r.key) ? 'checked' : ''} aria-label="Restore ${esc(r.key)}" style="margin-top:4px"><div class="grow"><div class="t">${name(r)}</div><div class="meta"><span class="chip ${cls}">${l}</span>${r.at ? `<span>Changed here ${esc(when(r.at))}</span>` : ''}</div><details style="margin-top:6px"><summary class="xs">What differs (${r.fields.length})</summary><div class="xs">${r.fields.slice(0, 12).map(f => `<div class="kv"><span>${esc(f.field)}</span><b>Here: ${esc(f.here)}<br>Backup: ${esc(f.backup)}</b></div>`).join('')}</div></details>${r.status === 'newer' && picked.has(r.key) ? `<label class="row nowrap xs" style="margin-top:6px"><input type="checkbox" data-allow="${esc(r.key)}" ${allow.has(r.key) ? 'checked' : ''}><span>Yes, replace the newer version here with the backup's</span></label>` : ''}<p class="xs mute" style="margin-top:4px">${why}</p></div></div>`; }).join('')}</div>
        <p class="note">Before restoring, a full copy of what's on this device now is downloaded and kept in this browser, so you can undo it.</p><button class="btn pri block" id="rs-go" ${picked.size ? '' : 'disabled'}>Restore ${picked.size} record${picked.size === 1 ? '' : 's'}</button>` : '<p class="sm">Nothing to restore: every record in the backup matches what\u2019s here.</p>'}`;
        out.querySelectorAll('[data-k]').forEach(c => c.onchange = () => { c.checked ? picked.add(c.dataset.k) : (picked.delete(c.dataset.k), allow.delete(c.dataset.k)); draw(); });
        out.querySelectorAll('[data-allow]').forEach(c => c.onchange = () => { c.checked ? allow.add(c.dataset.allow) : allow.delete(c.dataset.allow); draw(); });
        out.querySelectorAll('[data-all]').forEach(x => x.onclick = () => { picked.clear(); allow.clear(); if (x.dataset.all === 'safe') can.filter(r => ['missing', 'older'].includes(r.status)).forEach(r => picked.add(r.key)); draw(); });
        const go = out.querySelector('#rs-go'); if (go) go.onclick = async () => { go.disabled = true; go.textContent = 'Keeping a copy first…';
          const r = await restoreSelected(b, rows, picked, allow); download(r.copy, `level27-before-restore-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`);
          out.innerHTML = `${banner('check', `Restored ${r.restored} record${r.restored === 1 ? '' : 's'}`, `${r.skipped.length ? `${r.skipped.length} changed after the backup and weren't replaced. ` : ''}A copy from just before was downloaded and kept in this browser.`, '', 'ok')}<button class="btn block" id="rs-undo">Undo this restore</button>`;
          out.querySelector('#rs-undo').onclick = async () => { const c = (await copies()).find(x => x.id === r.copyId); if (!c) return; const u = await restorePreview(c.text); if (!u.ok) return; const keys = new Set(r.keys ?? u.rows.filter(pickable).map(x => x.key)); await restoreSelected(u, u.rows, keys, keys); closeSheet(true); toast('Restore undone'); }; };
      }; draw(); }; } });
}
/** Copies kept in this browser before each restore, newest first, each one downloadable. */
export async function openCopies() {
  const cs = await copies();
  openSheet({ title: 'Copies kept before restores', body: cs.length ? `<div class="list">${cs.map(c => `<div class="item"><div class="grow"><div class="t">${esc(c.kind)}</div><div class="meta">${esc(when(c.at))}</div></div><button class="btn sm" data-dl="${c.id}">Download</button></div>`).join('')}</div>` : '<p class="mute sm">No restore has been made on this device yet.</p>',
    init: s => s.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { const c = cs.find(x => x.id === +b.dataset.dl); download(c.text, `level27-copy-${new Date(c.at).toISOString().slice(0, 10)}.json`); }) });
}
export { exportDemo };
