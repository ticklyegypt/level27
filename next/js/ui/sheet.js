// Sheets (bottom sheet on phones, centered dialog on computers) and toasts.
// A sheet traps focus, closes with Escape or a tap outside, and gives focus back to what opened it.
import { $, esc } from './dom.js';
import { icon } from './icons.js';
let last = null, onClose = null;
export function openSheet({ title, body, foot = '', wide = false, init, close }) {
  closeSheet(true); last = document.activeElement; onClose = close || null;
  const host = $('#sheets');
  host.innerHTML = `<div class="scrim" data-scrim><div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="grab"></div><div class="sheet-head"><h2 id="sheet-title">${esc(title)}</h2><button class="btn ghost icon-btn sm" data-close aria-label="Close">${icon('x')}</button></div><div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}</div></div>`;
  const el = host.querySelector('.sheet');
  host.querySelector('[data-scrim]').addEventListener('mousedown', e => { if (e.target.hasAttribute('data-scrim')) closeSheet(); });
  el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeSheet()));
  el.addEventListener('keydown', e => { if (e.key !== 'Tab') return; const f = [...el.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const a = f[0], z = f.at(-1); if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); } });
  init?.(el);
  setTimeout(() => (el.querySelector('[autofocus]') || el.querySelector('input,textarea,select') || el.querySelector('[data-close]'))?.focus(), 40);
  return el;
}
export function closeSheet(silent) { const host = $('#sheets'); if (!host || !host.innerHTML) return; host.innerHTML = ''; const f = onClose; onClose = null; if (!silent) { f?.(); last?.focus?.(); } }
export const sheetOpen = () => !!$('#sheets')?.innerHTML;
addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
export function toast(msg, action) {
  const box = $('#toasts'); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { action.run(); t.remove(); };
  box.appendChild(t); setTimeout(() => t.remove(), action ? 5000 : 2600);
}
