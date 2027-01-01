// The + button: one place to add anything in a few taps.
import { today } from '../core/time.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { newTask } from '../screens/shared.js';
import { taskForm } from './taskform.js';
export function quickAdd() {
  const go = (h, then) => { closeSheet(true); location.hash = h; if (then) setTimeout(then, 60); };
  const opts = [['list', 'Task for today', () => { closeSheet(true); taskForm({}); }], ['inbox', 'Idea for later', () => { closeSheet(true); taskForm({ date: null }); }],
    ['money', 'Spending', () => go('#/money', () => import('../screens/money.js').then(m => m.spendForm()))], ['ice', 'Ice box item', () => go('#/money', () => import('../screens/money.js').then(m => m.iceForm()))],
    ['moon', 'Sleep, steps or heart rate', () => go('#/body', () => import('../screens/body.js').then(m => m.watchForm()))], ['body', 'Workout', () => go('#/body')],
    ['target', 'Savings goal', () => go('#/money', () => import('../screens/money.js').then(m => m.goalForm()))], ['image', 'Vision', () => go('#/you', () => import('../screens/you.js').then(m => m.visionForm()))]];
  openSheet({ title: 'Add', body: `<form id="qa" class="row nowrap"><label class="sr" for="qa-t">Quick capture</label><input class="input" id="qa-t" name="t" placeholder="Type it and press Enter" maxlength="140" autofocus><button class="btn pri">Save</button></form><p class="note" style="margin-bottom:14px">Quick capture goes to your Inbox, to plan later.</p><div class="qa-grid">${opts.map(([ic, l], i) => `<button class="btn" data-q="${i}" style="justify-content:flex-start">${icon(ic)} ${l}</button>`).join('')}</div>`,
    init: el => { el.querySelector('#qa').onsubmit = e => { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) { e.target.t.focus(); return; } newTask({ title: v, date: null }); closeSheet(true); toast('Saved to your Inbox'); };
      el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => opts[+b.dataset.q][2]()); } });
}
