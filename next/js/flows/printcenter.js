// Print Center: choose what to print (a day, days in a range, a week, a month, a report for any dates, or a custom
// booklet), a mode, the sections and their order, and privacy options; see every page; then print or save as PDF
// through the browser's own print dialog. Nothing is uploaded: the pages are built on this device from your records.
// The preview measures each block in the browser, so the pages follow the real layout; if anything would not fit
// a page, it packs again with more room before you can print, so nothing is ever cut off.
import { state } from '../core/store.js';
import { today, addDays, monthKey, prevMonth, niceDate, diffDays } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { openSheet, toast } from '../ui/sheet.js';
import { dailyBook, weeklyBook, monthlyReport, rangeReport, customBook, DAILY, WEEKLY, REPORT, MODES } from '../print/render.js';
import { qrSvg, loadQr } from '../print/qr.js';
import { badges } from '../screens/you.js';

export const KINDS = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['date', 'A date'], ['days', 'Days in a range'], ['week', 'A week'], ['month', 'A month'],
  ['last-month', 'Last month’s report'], ['range', 'Report for any dates'], ['custom', 'Custom booklet']];
export const FAMILY = k => k === 'week' ? 'weekly' : ['month', 'last-month', 'range'].includes(k) ? 'report' : 'daily';
const LISTS = { daily: DAILY, weekly: WEEKLY, report: REPORT };
let last = { kind: 'today', mode: 'standard', order: {}, picked: {}, combine: false, hideAmounts: false, hideWellbeing: false, qr: false, upcoming: true, unfinished: true, notesPages: 1 };

/** The sections for a book family, in the order chosen, with those picked. */
export function sectionsFor(choice, fam) {
  const all = LISTS[fam].map(x => x[0]), order = (choice.order?.[fam] || []).filter(k => all.includes(k));
  const ordered = [...order, ...all.filter(k => !order.includes(k))];
  const picked = choice.picked?.[fam] || MODES[choice.mode || 'standard'][fam];
  return ordered.filter(k => picked.includes(k));
}

export function buildBook(S, choice, T = today(), extra = {}) {
  const k = choice.kind, fam = FAMILY(k);
  const o = { ...choice, ...extra, printedAt: T, base: (typeof location !== 'undefined' ? location.origin + location.pathname : ''), sections: sectionsFor(choice, fam) };
  let got = []; if (fam === 'report' || k === 'custom') try { got = badges(S, T).filter(b => b[2]).map(b => b[0]); } catch { /* badges need the whole app; leave them out */ }
  if (k === 'today') return dailyBook(S, T, T, o);
  if (k === 'tomorrow') return dailyBook(S, addDays(T, 1), T, o);
  if (k === 'date') return dailyBook(S, choice.date || T, T, o);
  if (k === 'week') return weeklyBook(S, choice.date || T, T, o);
  if (k === 'month' || k === 'last-month') return monthlyReport(S, k === 'last-month' ? prevMonth(monthKey(T)) : (choice.month || monthKey(T)), T, { ...o, badges: got });
  if (k === 'range') return rangeReport(S, choice.from || T, choice.to || T, T, { ...o, badges: got });
  if (k === 'days' || k === 'custom') {
    const from = choice.from || T, to = choice.to || from, n = diffDays(from, to) + 1;
    if (!(n >= 1)) throw new Error('Pick a start date on or before the end date.');
    if (n > 31) throw new Error('Pick up to 31 days at a time.');
    const parts = []; for (let i = 0; i < n; i++) parts.push({ kind: 'day', date: addDays(from, i) });
    if (k === 'custom' && choice.withWeek) parts.push({ kind: 'week', date: from });
    if (k === 'custom' && choice.withReport) parts.push({ kind: 'report', from, to });
    return customBook(S, parts, T, { ...o, badges: got });
  }
  throw new Error('Pick what to print.');
}

function readForm(f, prev) {
  const v = n => f.elements.namedItem(n)?.value, c = n => !!f.elements.namedItem(n)?.checked, fam = FAMILY(v('kind'));
  const rows = [...f.querySelectorAll('[data-sec]')];
  return { ...prev, kind: v('kind'), mode: v('mode') || 'standard', date: v('date'), month: v('month'), from: v('from'), to: v('to'), withWeek: c('withWeek'), withReport: c('withReport'),
    order: { ...prev.order, [fam]: rows.map(r => r.dataset.sec) }, picked: { ...prev.picked, [fam]: rows.filter(r => r.querySelector('input').checked).map(r => r.dataset.sec) },
    combine: c('combine'), hideAmounts: c('hideAmounts'), hideWellbeing: c('hideWellbeing'), qr: c('qr'), upcoming: c('upcoming'), unfinished: c('unfinished'),
    notesPages: Math.max(1, Math.min(10, +v('notesPages') || 1)) };
}
const field = (name, label, html) => `<label class="field" data-f="${name}"><span>${esc(label)}</span>${html}</label>`;
const check = (name, label, on, hint = '') => `<label class="row nowrap sm" style="gap:8px"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${esc(label)}${hint ? ` <span class="mute xs">${esc(hint)}</span>` : ''}</label>`;
export function sectionRows(c, fam) {
  const all = LISTS[fam], order = (c.order?.[fam] || []).filter(k => all.some(x => x[0] === k)), keys = [...order, ...all.map(x => x[0]).filter(k => !order.includes(k))];
  const picked = c.picked?.[fam] || MODES[c.mode || 'standard'][fam], name = k => all.find(x => x[0] === k)[1];
  return keys.map((k, i) => `<div class="row nowrap sm" data-sec="${k}" style="gap:6px;align-items:center">
    <button class="btn ghost xs" type="button" data-move="up" aria-label="Move ${esc(name(k))} up" ${i === 0 ? 'disabled' : ''}>↑</button>
    <button class="btn ghost xs" type="button" data-move="down" aria-label="Move ${esc(name(k))} down" ${i === keys.length - 1 ? 'disabled' : ''}>↓</button>
    <label class="row nowrap" style="gap:8px"><input type="checkbox" ${picked.includes(k) ? 'checked' : ''}> ${esc(name(k))}</label></div>`).join('');
}

export function openPrintCenter(preset = {}) {
  const T = today(), c = { ...last, ...preset };
  const body = `<form id="pc" class="col" style="gap:12px">
    <div class="row wrap" style="gap:8px" role="radiogroup" aria-label="What to print">${KINDS.map(([k, l]) => `<label class="chip"><input type="radio" name="kind" value="${k}" ${c.kind === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
    <div class="row wrap" style="gap:12px">
      ${field('date', 'Date', `<input class="input" type="date" name="date" value="${esc(c.date || T)}">`)}
      ${field('month', 'Month', `<input class="input" type="month" name="month" value="${esc(c.month || monthKey(T))}">`)}
      ${field('from', 'From', `<input class="input" type="date" name="from" value="${esc(c.from || T)}">`)}
      ${field('to', 'To', `<input class="input" type="date" name="to" value="${esc(c.to || addDays(T, 2))}">`)}
    </div>
    <div data-f="custom" class="row wrap" style="gap:12px">${check('withWeek', 'Add the week', c.withWeek)}${check('withReport', 'Add a report for these days', c.withReport)}</div>
    <div class="row wrap" style="gap:8px" role="radiogroup" aria-label="Mode">${[['compact', 'Compact'], ['standard', 'Standard'], ['comprehensive', 'Comprehensive']].map(([k, l]) => `<label class="chip"><input type="radio" name="mode" value="${k}" ${(c.mode || 'standard') === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
    <fieldset class="col" style="gap:4px;border:0;padding:0"><legend class="sm"><b>Sections and their order</b></legend><div id="pc-secs" class="col" style="gap:2px"></div>
      <div class="row" style="gap:8px;margin-top:4px"><button class="btn ghost sm" type="button" data-pc="all">Pick all</button><button class="btn ghost sm" type="button" data-pc="mode">The mode’s usual set</button></div></fieldset>
    <fieldset class="col" style="gap:6px;border:0;padding:0"><legend class="sm"><b>Options</b></legend>
      <div data-f="dailyopts" class="col" style="gap:6px">
        ${check('combine', 'Personal and SpaceCo tasks in one list', c.combine)}
        ${check('unfinished', 'Include unfinished tasks from earlier days', c.unfinished)}
        ${check('upcoming', 'Include deadlines in the next 7 days', c.upcoming)}
        ${field('notesPages', 'Pages of each kind of notes page', `<input class="input" type="number" name="notesPages" min="1" max="10" value="${esc(c.notesPages || 1)}" style="max-width:6em">`)}
      </div>
      ${check('hideAmounts', 'Hide amounts', c.hideAmounts, 'balances, spending and money charts are left out of the page')}
      ${check('hideWellbeing', 'Leave out faith and well-being records', c.hideWellbeing, 'prayers, habits, sleep and steps print as blank boxes')}
      ${check('qr', 'Add a QR code that opens this page in Level 27', c.qr, 'holds only the app address; signing in is still needed')}
    </fieldset>
    <div class="err" role="alert" hidden></div>
    <p class="sm" id="pc-count" aria-live="polite"></p>
    <div class="cb-preview" id="pc-prev" aria-label="Print preview"></div></form>`;
  const foot = `<button class="btn ghost" data-close>Close</button><button class="btn" data-pc="pdf">Save as PDF</button><button class="btn pri" data-pc="print">Print</button>`;
  openSheet({ title: 'Print Center', wide: true, body, foot, init: el => {
    const f = el.querySelector('#pc'), secs = el.querySelector('#pc-secs');
    let fam = FAMILY(c.kind), cur = c, book = null, timer = 0;
    const show = () => { const k = f.elements.namedItem('kind').value;
      const vis = { date: ['date', 'week'], month: ['month'], from: ['days', 'range', 'custom'], to: ['days', 'range', 'custom'], custom: ['custom'], dailyopts: ['today', 'tomorrow', 'date', 'days', 'custom'] };
      for (const [n, ks] of Object.entries(vis)) el.querySelectorAll(`[data-f="${n}"]`).forEach(x => { x.hidden = !ks.includes(k); });
      if (FAMILY(k) !== fam) { fam = FAMILY(k); secs.innerHTML = sectionRows(cur, fam); } };
    secs.innerHTML = sectionRows(cur, fam);
    const preview = async () => {
      const err = el.querySelector('.err'); err.hidden = true; cur = readForm(f, cur); last = cur; book = null;
      try {
        if (cur.qr) await loadQr().catch(() => null);
        const host = el.querySelector('#pc-prev'), m = measurer();
        let b = null;
        try {
          for (const scale of [1, 1.08, 1.18, 1.3]) { // pack; if any page would overflow in the real layout, pack again with more room
            b = buildBook(state(), cur, T, { qrSvg: t => qrSvg(t), measure: scale === 1 ? m.fn : null, scale });
            host.innerHTML = b.html; fit(host);
            if (![...host.querySelectorAll('.cb-body')].some(x => x.scrollHeight > x.clientHeight + 2)) break;
          }
        } finally { m.done(); }
        book = b;
        const byKey = new Map(); b.pages.forEach((p, i) => (p.keys || [p.key]).forEach(k => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i + 1); }));
        const names = Object.fromEntries(LISTS[fam].map(x => [x[0], x[1]]));
        el.querySelector('#pc-count').innerHTML = `<b>${b.pages.length} page${b.pages.length === 1 ? '' : 's'}, A4.</b> ` + [...byKey].filter(([k]) => names[k]).map(([k, ps]) => `${esc(names[k])}: ${ps[0] === ps.at(-1) ? `page ${ps[0]}` : `pages ${ps[0]}–${ps.at(-1)}`}`).join(' · ');
        return b;
      } catch (e) { err.textContent = e.message; err.hidden = false; return null; }
    };
    f.addEventListener('input', e => {
      if (e.target.name === 'mode') { cur = readForm(f, cur); cur.picked = { ...cur.picked, [fam]: MODES[cur.mode][fam] }; secs.innerHTML = sectionRows(cur, fam); }
      show(); clearTimeout(timer); timer = setTimeout(preview, 180); });
    el.addEventListener('click', async e => {
      const mv = e.target.closest('[data-move]');
      if (mv) { const row = mv.closest('[data-sec]'), sib = mv.dataset.move === 'up' ? row.previousElementSibling : row.nextElementSibling; if (sib) { if (mv.dataset.move === 'up') sib.before(row); else sib.after(row); cur = readForm(f, cur); secs.innerHTML = sectionRows(cur, fam); preview(); } return; }
      const a = e.target.closest('[data-pc]')?.dataset.pc; if (!a) return;
      if (a === 'all' || a === 'mode') { cur = readForm(f, cur); cur.picked = { ...cur.picked, [fam]: a === 'all' ? LISTS[fam].map(x => x[0]) : MODES[cur.mode][fam] }; secs.innerHTML = sectionRows(cur, fam); preview(); return; }
      const b = book || await preview(); if (!b) return;
      if (a === 'pdf') toast('In the print window, choose “Save as PDF” as the printer.');
      printHTML(b.html);
    });
    show(); preview();
  } });
}
/** Measures blocks in a hidden page-width box, in mm. Used only while the Print Center is open. */
function measurer() {
  if (typeof document === 'undefined') return { fn: null, done() {} };
  const box = document.createElement('div'); box.className = 'cb-book cb-measure'; box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;left:-10000px;top:0;width:178mm;visibility:hidden;'; document.body.appendChild(box);
  const px = 96 / 25.4, cache = new Map();
  return { fn: html => { if (cache.has(html)) return cache.get(html); box.innerHTML = `<div style="display:flow-root">${html}</div>`; const h = box.firstChild.getBoundingClientRect().height / px; cache.set(html, h); return h; },
    done() { box.remove(); } };
}
function fit(host) { // scale the A4 pages to the preview's width, keeping their real layout
  const w = host.clientWidth - 24, px = 210 * 96 / 25.4, s = Math.min(1, w / px);
  host.querySelectorAll('.cb-page').forEach(p => { p.style.transform = `scale(${s})`; p.style.marginBottom = `${(s - 1) * 297 * 96 / 25.4 + 12}px`; p.style.marginRight = `${(s - 1) * px}px`; });
}
export function printHTML(html) {
  const host = document.getElementById('print'); if (!host) return;
  host.innerHTML = html; document.body.classList.add('cb-printing');
  const done = () => { document.body.classList.remove('cb-printing'); host.innerHTML = ''; removeEventListener('afterprint', done); };
  addEventListener('afterprint', done); window.print();
}
export const printToday = () => { try { printHTML(buildBook(state(), { ...last, kind: 'today' }).html); } catch (e) { toast(e.message); } };
export { niceDate };
