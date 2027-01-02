// Print Center: choose what to print (a day, tomorrow, a week, a month's report or a custom booklet), pick pages and
// options, see the pages, then print or save as PDF through the browser's own print dialog. Nothing is uploaded:
// the pages are built on this device from your records, so this works offline too.
import { state } from '../core/store.js';
import { today, addDays, monthKey, prevMonth, niceDate } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { openSheet, toast } from '../ui/sheet.js';
import { dailyBook, weeklyBook, monthlyReport, customBook, PAGES, DEFAULT_PAGES } from '../print/render.js';
import { qrSvg, loadQr } from '../print/qr.js';
import { badges } from '../screens/you.js';
import { service } from '../calc/service.js';

const KINDS = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['date', 'A date'], ['week', 'A week'], ['month', 'A month'], ['last-month', 'Last month’s report'], ['custom', 'Custom booklet']];
let last = { kind: 'today', pages: DEFAULT_PAGES, combine: false, hideAmounts: false, qr: false, upcoming: true, unfinished: true, reflection: true };

export function buildBook(S, choice, T = today(), extra = {}) {
  const o = { ...choice, printedAt: T, base: (typeof location !== 'undefined' ? location.origin + location.pathname : ''), ...extra };
  const k = choice.kind;
  if (k === 'today') return dailyBook(S, T, T, o);
  if (k === 'tomorrow') return dailyBook(S, addDays(T, 1), T, o);
  if (k === 'date') return dailyBook(S, choice.date || T, T, o);
  if (k === 'week') return weeklyBook(S, choice.date || T, T, o);
  if (k === 'month' || k === 'last-month') {
    const mk = k === 'last-month' ? prevMonth(monthKey(T)) : (choice.month || monthKey(T));
    const cd = S.settings?.countdown ? service(S.settings.countdown, S.settings.longDays || [], mk + '-28') : null;
    let got = []; try { got = badges(S, T).filter(b => b[2]).map(b => b[0]); } catch { /* badges need the whole app; leave them out */ }
    return monthlyReport(S, mk, T, { ...o, badges: got, countdown: cd ? { left: cd.left, pc: Math.round(cd.pc * 100) } : null });
  }
  if (k === 'custom') {
    const from = choice.date || T, n = Math.min(14, Math.max(1, +choice.days || 1)), parts = [];
    for (let i = 0; i < n; i++) parts.push({ kind: 'day', date: addDays(from, i) });
    if (choice.withWeek) parts.push({ kind: 'week', date: from });
    if (choice.withMonth) parts.push({ kind: 'month', mk: monthKey(from) });
    return customBook(S, parts, T, o);
  }
  throw new Error('Pick what to print.');
}

function readForm(f) {
  const v = n => f.elements.namedItem(n)?.value, c = n => !!f.elements.namedItem(n)?.checked;
  return { kind: v('kind'), date: v('date'), month: v('month'), days: v('days'), withWeek: c('withWeek'), withMonth: c('withMonth'),
    pages: [...f.querySelectorAll('[name=page]:checked')].map(x => x.value), combine: c('combine'), hideAmounts: c('hideAmounts'), qr: c('qr'),
    upcoming: c('upcoming'), unfinished: c('unfinished'), reflection: c('reflection') };
}
const field = (name, label, html) => `<label class="field" data-f="${name}"><span>${esc(label)}</span>${html}</label>`;
const check = (name, label, on, hint = '') => `<label class="row nowrap sm" style="gap:8px"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${esc(label)}${hint ? ` <span class="mute xs">${esc(hint)}</span>` : ''}</label>`;

export function openPrintCenter(preset = {}) {
  const T = today(), c = { ...last, ...preset };
  const body = `<form id="pc" class="col" style="gap:12px">
    <div class="row wrap" style="gap:8px" role="radiogroup" aria-label="What to print">${KINDS.map(([k, l]) => `<label class="chip"><input type="radio" name="kind" value="${k}" ${c.kind === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
    <div class="row wrap" style="gap:12px">
      ${field('date', 'Date', `<input class="input" type="date" name="date" value="${esc(c.date || T)}">`)}
      ${field('month', 'Month', `<input class="input" type="month" name="month" value="${esc(c.month || monthKey(T))}">`)}
      ${field('days', 'Number of days', `<input class="input" type="number" name="days" min="1" max="14" value="${esc(c.days || 3)}">`)}
    </div>
    <div data-f="custom" class="row wrap" style="gap:12px">${check('withWeek', 'Add the week', c.withWeek)}${check('withMonth', 'Add the month report', c.withMonth)}</div>
    <fieldset data-f="pages" class="col" style="gap:6px;border:0;padding:0"><legend class="sm"><b>Pages</b></legend>
      <div class="row wrap" style="gap:6px 14px">${PAGES.map(([k, l]) => check('page', l, (c.pages || DEFAULT_PAGES).includes(k)).replace('name="page"', `name="page" value="${k}"`)).join('')}</div>
      <div class="row" style="gap:8px"><button class="btn ghost sm" type="button" data-pc="all">Print everything</button><button class="btn ghost sm" type="button" data-pc="usual">The usual six</button></div></fieldset>
    <fieldset class="col" style="gap:6px;border:0;padding:0"><legend class="sm"><b>Options</b></legend>
      ${check('combine', 'Personal and SpaceCo tasks in one list', c.combine)}
      ${check('unfinished', 'Include unfinished tasks from earlier days', c.unfinished)}
      ${check('upcoming', 'Include deadlines in the next 7 days', c.upcoming)}
      ${check('reflection', 'Monthly report: add the reflection and next-month page', c.reflection)}
      ${check('hideAmounts', 'Hide amounts (balances and spending show as ••••)', c.hideAmounts)}
      ${check('qr', 'Add a QR code that opens this page in Level 27', c.qr, 'holds only the app address; signing in is still needed')}
    </fieldset>
    <div class="err" role="alert" hidden></div>
    <p class="sm mute" id="pc-count"></p>
    <div class="cb-preview" id="pc-prev" aria-label="Print preview"></div></form>`;
  const foot = `<button class="btn ghost" data-close>Close</button><button class="btn" data-pc="pdf">Save as PDF</button><button class="btn primary" data-pc="print">Print</button>`;
  openSheet({ title: 'Print Center', wide: true, body, foot, init: el => {
    const f = el.querySelector('#pc');
    const show = () => { const k = f.elements.namedItem('kind').value;
      const vis = { date: ['date', 'week', 'custom'], month: ['month'], days: ['custom'], custom: ['custom'], pages: ['today', 'tomorrow', 'date', 'custom'] };
      for (const [n, ks] of Object.entries(vis)) el.querySelectorAll(`[data-f="${n}"]`).forEach(x => { x.hidden = !ks.includes(k); }); };
    let timer = 0;
    const preview = async () => {
      const ch = readForm(f), err = el.querySelector('.err'); err.hidden = true; last = { ...last, ...ch };
      try {
        if (ch.qr) await loadQr().catch(() => null);
        const b = buildBook(state(), ch, T, { qrSvg: t => qrSvg(t) });
        el.querySelector('#pc-prev').innerHTML = b.html; el.querySelector('#pc-count').textContent = `${b.pages.length} page${b.pages.length === 1 ? '' : 's'}, A4.`;
        fit(el.querySelector('#pc-prev')); return b;
      } catch (e) { err.textContent = e.message; err.hidden = false; return null; }
    };
    f.addEventListener('input', () => { show(); clearTimeout(timer); timer = setTimeout(preview, 150); });
    el.addEventListener('click', async e => {
      const a = e.target.closest('[data-pc]')?.dataset.pc; if (!a) return;
      if (a === 'all' || a === 'usual') { f.querySelectorAll('[name=page]').forEach(x => { x.checked = a === 'all' || DEFAULT_PAGES.includes(x.value); }); preview(); return; }
      const b = await preview(); if (!b) return;
      if (a === 'pdf') toast('In the print window, choose “Save as PDF” as the printer.');
      printHTML(b.html);
    });
    show(); preview();
  } });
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
