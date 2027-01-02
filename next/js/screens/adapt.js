// V7 Adaptive Life OS preview screen (sample data only). Ideas from your own records, each applied only
// after you confirm it, with a history and Undo. Nothing here reaches your real account.
import { state, update } from '../core/store.js';
import { today } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, empty, banner } from '../ui/components.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import * as A from '../adapt/engine.js';

export const title = 'Fit it to me';
const when = ms => new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function rerender() { dispatchEvent(new Event('hashchange')); }

export function render(S) {
  const T = today(), ps = A.proposals(structuredClone(S), T, Date.now()), log = A.history(structuredClone(S));
  const list = ps.length ? ps.map(p => `<div class="item col" style="align-items:stretch" data-rule="${esc(p.rule)}"><b>${esc(p.title)}</b>
      <p class="sm" style="margin:4px 0 2px"><span class="mute">What I saw:</span> ${esc(p.saw)}</p><p class="sm" style="margin:0 0 8px"><span class="mute">The change:</span> ${esc(p.change)}</p>
      <div class="row" style="gap:8px"><button class="btn pri sm" data-act="ad-review" data-rule="${esc(p.rule)}">Review</button><button class="btn ghost sm" data-act="ad-decline" data-rule="${esc(p.rule)}">Not now</button></div></div>`).join('')
    : empty('check', 'Nothing to change right now', 'Ideas show here when your records show a clear pattern over the last 4 weeks.');
  const hist = log.length ? log.slice(0, 20).map(e => `<div class="item"><div class="grow"><div class="t">${esc(e.title)}</div><div class="meta"><span>${esc(when(e.at))}</span><span>${e.ops.length} change${e.ops.length === 1 ? '' : 's'}${e.skipped ? `, ${e.skipped} left as you had it` : ''}</span>${e.undone ? '<span class="chip">Undone</span>' : ''}</div></div>${e.undone || !e.ops.length ? '' : `<button class="btn ghost sm" data-act="ad-undo" data-id="${esc(e.id)}">Undo</button>`}</div>`).join('')
    : '<p class="sm mute">Nothing changed yet.</p>';
  return pageHead('Fit it to me', 'Preview of V7 \u00b7 sample data only', `<a class="btn ghost" href="#/you">${icon('back')} You</a>`)
    + banner('info', 'Preview', 'Level 27 looks at your last 4 weeks and suggests small changes to reminders and plans. Nothing changes until you confirm it, and every change can be undone.')
    + `<div class="grid">${card('Ideas', list, { icon: 'spark', id: 'ad-ideas' })}${card('What changed', hist, { icon: 'clock', id: 'ad-history' })}</div>`;
}
export function bind() { }
export const actions = {
  'ad-review': el => {
    const p = A.proposals(structuredClone(state()), today(), Date.now()).find(x => x.rule === el.dataset.rule); if (!p) return;
    openSheet({ title: p.title, body: `<p class="sm"><b>What I saw</b><br>${esc(p.saw)}</p><p class="sm"><b>What changes</b><br>${esc(p.change)}</p><p class="xs mute">Only this changes. If you've changed any of it yourself since, your version is kept. You can undo it from What changed.</p>`,
      foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn pri" id="ad-apply">Make this change</button>',
      init: s => { s.querySelector('#ad-apply').onclick = () => { let e; update(S => { e = A.apply(S, p, { now: Date.now(), T: today() }); }); closeSheet(true); toast(e.ops.length ? 'Changed. You can undo it.' : 'Nothing changed: it was already different.'); rerender(); }; } });
  },
  'ad-decline': el => { update(S => { A.decline(S, el.dataset.rule, Date.now()); }); toast('OK. It won\u2019t come back for 30 days.'); rerender(); },
  'ad-undo': el => { let r; update(S => { r = A.undo(S, el.dataset.id, { now: Date.now() }); }); toast(!r ? 'Already undone' : r.kept ? `Put back ${r.back}; ${r.kept} you had changed since stayed as you left it.` : 'Put back.'); rerender(); },
};
