// V4 Connections Center (preview only). Every connection here is synthetic: made-up data, no network, no account.
// It shows how outside sources will plug in: status, permissions, last sync, errors, disconnect and import history.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate } from '../core/time.js';
import { egp, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, banner, chip, empty } from '../ui/components.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { createHub, flagsFor } from '../connect/core.js';
import { syntheticCalendar, syntheticHealthConnect, occurrences } from '../connect/synthetic.js';
import { table, readRows, preview, reconcile, importBatch, undoBatch } from '../import/engine.js';

export const title = 'Connections';
const NS = 'l27v2:demo:v4-connect';
const load = () => { try { return JSON.parse(localStorage.getItem(NS)) || {}; } catch { return {}; } };
const saved = load(), hubStore = saved.hub || {}, flags = flagsFor('demo', { connections: true, calendar: true, statements: true, health: true });
const cal = syntheticCalendar(), health = syntheticHealthConnect({ permission: 'ask', days: { [addDays(today(), -1)]: { steps: 7400, sleep: 7 } } });
const hub = createHub(hubStore, [cal, health], { flags });
const persist = () => { try { localStorage.setItem(NS, JSON.stringify({ hub: hubStore })); } catch { /* storage off */ } };
let paste = null; // {grid, map, plan, recon}
// A demo reset clears the stored sample connections; forget the ones held in memory too.
addEventListener('l27-demo-reset', () => { Object.assign(hubStore, { connections: {}, cursors: {}, external: {}, runs: [] }); health.device.permission = 'ask'; paste = null; });
const rerender = () => dispatchEvent(new Event('hashchange'));
const when = t => t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never';
const STATUS = { off: ['Not connected', ''], connected: ['Connected', 'ok'], error: ['Problem', 'danger'], revoked: ['Access taken back', 'warn'] };

function row(c, extra = '') {
  const s = hub.status(c.id), [label, tone] = STATUS[s.status] || STATUS.off, n = hub.records(c.id).length;
  return `<div class="item col" style="align-items:stretch"><div class="row nowrap"><b class="grow">${esc(c.name)}</b>${chip(label, tone)}</div>
    <p class="xs mute">Reads: ${esc((s.scopes?.length ? s.scopes : c.scopes).join(', '))} \u00b7 read-only \u00b7 last sync ${esc(when(s.lastSync))} \u00b7 ${plural(n, 'record')} kept</p>
    ${s.lastError ? `<p class="xs" role="alert">${esc(s.lastError)}</p>` : ''}${extra}
    <div class="row" style="gap:6px">${s.status === 'connected' ? `<button class="btn sm" data-act="cx-sync" data-id="${c.id}">Sync now</button><button class="btn sm ghost" data-act="cx-off" data-id="${c.id}">Disconnect</button>` : `<button class="btn sm pri" data-act="cx-on" data-id="${c.id}">Connect (sample)</button>`}${c.id === 'calendar' && s.status === 'connected' ? '<button class="btn sm ghost" data-act="cx-cal-change">Sample change on the calendar</button><button class="btn sm ghost" data-act="cx-revoke" data-id="calendar">Sample: access taken back</button>' : ''}${c.id === 'health' && s.status === 'connected' ? '<button class="btn sm ghost" data-act="cx-revoke" data-id="health">Sample: permission removed</button>' : ''}</div></div>`;
}
function calendarSnapshot() {
  const T = today(), occ = hub.records('calendar').flatMap(r => occurrences(r.data, T, addDays(T, 21))).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  if (!occ.length) return '';
  return `<div class="list" style="margin-top:6px">${occ.slice(0, 8).map(o => `<div class="item"><div class="grow"><b>${esc(o.title)}</b><div class="xs mute">${esc(niceDate(o.date))}${o.allDay ? ', all day' : ' at ' + esc(o.time)}</div></div></div>`).join('')}</div><p class="xs mute">Saved on this device, so it shows offline too. Nothing is written to the calendar.</p>`;
}
function statementCard() {
  const S = state(), batches = Object.values(S.importBatches || {}).sort((a, b) => b.at - a.at);
  const head = paste?.grid?.[paste.map.header ?? 0] || [];
  const headerPick = paste ? `<label class="field"><span>Column names are on row</span><select class="input" name="header">${paste.grid.slice(0, 15).map((r, i) => `<option value="${i}" ${i === paste.map.header ? 'selected' : ''}>${i + 1}: ${esc(r.join(' \u00b7 ').slice(0, 50))}</option>`).join('')}</select></label>` : '';
  const sel = (k, label) => `<label class="field"><span>${label}</span><select class="input" name="${k}"><option value="-1">None</option>${head.map((h, i) => `<option value="${i}" ${paste.map[k] === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select></label>`;
  const planHtml = paste?.plan ? `<p class="sm">${plural(paste.plan.length, 'row')} read${paste.skipped ? `, ${paste.skipped} skipped` : ''}. ${paste.recon.checked ? (paste.recon.ok ? `Balances add up (${egp(paste.recon.opening)} to ${egp(paste.recon.closing)}).` : `Balances are off by ${egp(Math.abs(paste.recon.difference))}: check the rows before importing.`) : 'No balance column, so the total can\u2019t be checked.'}</p>
    <div style="overflow-x:auto"><table class="sm" style="width:100%;border-collapse:collapse"><thead><tr><th></th><th align="left">Day</th><th align="left">Details</th><th align="right">Amount</th><th align="left">Kind</th><th align="left">Check</th></tr></thead><tbody>${paste.plan.map((r, i) => `<tr><td><input type="checkbox" data-cx-pick="${i}" ${r.pick ? 'checked' : ''} aria-label="Import ${esc(r.desc)}"></td><td>${esc(r.date)}</td><td>${esc(r.desc)}</td><td align="right">${r.dir === 'out' ? '\u2212' : '+'}${esc(egp(r.a))}</td><td>${esc({ expense: 'Spending', refund: 'Refund', income: 'Income', salary: 'Salary', transfer: 'Own transfer' }[r.cls])}</td><td>${esc({ new: 'New', imported: 'Already imported', twice: 'Twice in this file', maybe: 'Maybe typed in already' }[r.kind])}</td></tr>`).join('')}</tbody></table></div>
    <div class="row"><button class="btn pri" data-act="cx-import">Import the ticked rows</button><button class="btn ghost" data-act="cx-clear">Start over</button></div>` : '';
  return card('Statement import', `<p class="sm mute" style="margin-top:-6px">Paste a table copied from Excel or your bank's page, or a CSV. You choose the columns. Nothing is sent anywhere, and no bank is connected.</p>
    <form id="cx-paste" class="col"><label class="field"><span>Pasted table</span><textarea class="input" name="t" rows="4" placeholder="Date\tDetails\tDebit\tCredit\tBalance"></textarea></label><div class="row"><button class="btn" type="submit">Read it</button><button class="btn ghost" type="button" data-act="cx-sample">Use a sample statement</button></div>
    <label class="field"><span>Or pick a file: CSV, Excel (.xlsx) or a text PDF</span><input class="input" type="file" id="cx-file" accept=".csv,.txt,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label><p class="xs mute">The file is read on this device and never uploaded.</p></form>
    ${paste ? `<form id="cx-map" class="row" style="gap:8px;margin-top:8px">${headerPick}${sel('date', 'Date')}${sel('desc', 'Details')}${sel('amount', 'Amount')}${sel('debit', 'Debit')}${sel('credit', 'Credit')}${sel('balance', 'Balance')}</form>` : ''}${planHtml}
    <h4 style="margin-top:14px">Import history</h4>${batches.length ? `<div class="list">${batches.map(b => `<div class="item"><div class="grow"><b>${esc(when(b.at))}</b><div class="xs mute">${plural(b.added, 'row')} added of ${b.rows}${b.undone ? ' \u00b7 undone ' + esc(when(b.undone)) : ''}</div></div>${b.undone ? '' : `<button class="btn sm ghost" data-act="cx-undo" data-id="${esc(b.id)}">Undo</button>`}</div>`).join('')}</div>` : '<p class="sm mute">No imports yet.</p>'}`, { icon: 'upload' });
}
export function render() {
  return pageHead('Connections', 'Preview of V4 \u00b7 sample connections only', '<a class="btn ghost" href="#/you">' + icon('back') + ' You</a>')
    + banner('info', 'Preview', 'Every connection here is a sample with made-up data. Nothing connects to Google, a bank or your phone, and all of this is off in your account.')
    + `<div class="grid">${card('Connected sources', `<div class="list">${row(cal, calendarSnapshot())}${row(health, '<p class="xs mute">Steps and sleep would come in next to what you type; a day you entered yourself is never overwritten. Needs an Android app: see the V4 notes.</p>')}
      <div class="item col" style="align-items:stretch"><div class="row nowrap"><b class="grow">Encrypted backup to Drive or Cloudflare</b>${chip('Designed, not built')}</div><p class="xs mute">Manual encrypted export works today in You, Backup.</p></div>
      <div class="item col" style="align-items:stretch"><div class="row nowrap"><b class="grow">Gmail</b>${chip('Off')}</div><p class="xs mute">Feasibility notes only. Your inbox is not read or copied.</p></div></div>`, { icon: 'link' })}${statementCard()}</div>`;
}
export function bind(root) {
  const fi = root.querySelector('#cx-file'); if (fi) fi.onchange = () => fi.files[0] && readFile(fi.files[0]);
  const f = root.querySelector('#cx-paste');
  if (f) f.onsubmit = e => { e.preventDefault(); read(f.elements.namedItem('t').value); };
  const m = root.querySelector('#cx-map');
  if (m) m.onchange = e => { const h = +m.elements.namedItem('header').value; if (e.target.name === 'header' && h !== paste.map.header) paste.map = guess(paste.grid[h] || [], h); else for (const k of ['date', 'desc', 'amount', 'debit', 'credit', 'balance']) paste.map[k] = +m.elements.namedItem(k).value; plan(); rerender(); };
  root.querySelectorAll('[data-cx-pick]').forEach(b => b.onchange = () => { paste.plan[+b.dataset.cxPick].pick = b.checked; });
}
function headerRow(grid) { const i = grid.findIndex(r => r.some(c => /^(date|transaction date|posting date|value date|التاريخ)$/i.test(String(c).trim()))); return i < 0 ? 0 : i; }
function guess(head, header = 0) { const f = re => head.findIndex(h => re.test(h.toLowerCase())); return { header, date: f(/date|تاريخ/), desc: f(/detail|desc|narr|merchant|بيان/), amount: f(/^amount|المبلغ/), debit: f(/debit|out|مدين/), credit: f(/credit|in$|دائن/), balance: f(/balance|رصيد/) }; }
function read(text) { useGrid(table(text)); }
function useGrid(grid, header = headerRow(grid)) { if (!grid.length) { toast('Nothing to read'); return; } paste = { grid, map: guess(grid[header] || [], header) }; plan(); rerender(); }
// Older browsers (and the headless test runner) lack Blob.text and arrayBuffer: FileReader does the same job.
const readAs = (file, kind) => file[kind] ? file[kind]() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); kind === 'text' ? r.readAsText(file) : r.readAsArrayBuffer(file); });
async function readFile(file) {
  if (file.size > 10e6) { toast('That file is over 10 MB. Export a shorter period.'); return; }
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.xlsx')) { const { readXlsx } = await import('../import/xlsx.js'); useGrid(await readXlsx(await readAs(file, 'arrayBuffer'))); }
    else if (name.endsWith('.pdf')) { toast('Reading the PDF\u2026'); const { readPdf } = await import('../import/pdf.js'); const g = await readPdf(await readAs(file, 'arrayBuffer')); useGrid(g.rows, g.header < 0 ? 0 : g.header); }
    else read(await readAs(file, 'text'));
  } catch (e) { toast(e.message || 'That file could not be read.'); }
}
function plan() { const r = readRows(paste.grid, paste.map); if (!r.ok) { paste.plan = null; toast(r.why); return; } paste.plan = preview(state(), r.rows); paste.skipped = r.skipped.length; paste.recon = reconcile(r.rows); }
const SAMPLE = ['Date\tDetails\tDebit\tCredit\tBalance', '02/01/2027\tCarrefour Maadi\t850.50\t\t4149.50', '03/01/2027\tUber trip\t120\t\t4029.50', '05/01/2027\tTransfer to savings account (own account)\t2000\t\t2029.50', '07/01/2027\tRefund Noon order\t\t450\t2479.50', '09/01/2027\tPharmacy\t180.25\t\t2299.25'].join('\n');
export const actions = {
  'cx-on': async el => { const out = await hub.connect(el.dataset.id, { ok: true }); persist(); toast(out.status === 'connected' ? 'Connected (sample)' : out.lastError); await hub.sync(el.dataset.id); persist(); rerender(); },
  'cx-sync': async el => { const r = await hub.sync(el.dataset.id); persist(); toast(r.errors.length ? 'Sync problem: ' + r.errors[0] : `${r.added} new, ${r.changed} changed, ${r.removed} removed`); rerender(); },
  'cx-off': el => openSheet({ title: 'Disconnect?', body: '<p>It stops reading from this source. What was brought in stays, marked with where it came from.</p>', foot: '<button class="btn ghost" data-close>Keep it</button><button class="btn" id="cx-keep">Disconnect, keep records</button><button class="btn danger" id="cx-drop">Disconnect and remove records</button>',
    init: s => { s.querySelector('#cx-keep').onclick = async () => { await hub.disconnect(el.dataset.id); persist(); closeSheet(true); rerender(); }; s.querySelector('#cx-drop').onclick = async () => { await hub.disconnect(el.dataset.id, { removeRecords: true }); persist(); closeSheet(true); rerender(); }; } }),
  'cx-cal-change': () => { cal.server.put({ id: 'e9', summary: 'Sample: new meeting', start: { dateTime: addDays(today(), 2) + 'T08:00:00Z' }, end: { dateTime: addDays(today(), 2) + 'T09:00:00Z' } }); toast('A sample event was added on the calendar side. Sync to bring it in.'); },
  'cx-revoke': el => { if (el.dataset.id === 'calendar') cal.server.revoked = true; else health.device.permission = 'revoked'; toast('Sample: access was taken back. Sync to see how it shows.'); },
  'cx-sample': () => read(SAMPLE),
  'cx-clear': () => { paste = null; rerender(); },
  'cx-import': () => { if (!paste?.plan) return; const picks = paste.plan.map((r, i) => r.pick ? i : -1).filter(i => i >= 0); if (!picks.length) { toast('Tick at least one row'); return; }
    let out; update(S => { out = importBatch(S, paste.plan, picks, { id: 'imp' + Date.now().toString(36), at: Date.now(), source: 'paste' }); }); toast(`${out.added} added${out.skipped.length ? `, ${out.skipped.length} left out` : ''}`); paste = null; rerender(); },
  'cx-undo': el => { let n = 0; update(S => { n = undoBatch(S, el.dataset.id); }); toast(`${n} removed`); rerender(); }
};
