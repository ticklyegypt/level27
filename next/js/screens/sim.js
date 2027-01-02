// V6 Life Simulation prototype screen (preview only, sample data). "What if" for money; nothing is saved to your records.
import { today, MON } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, card, banner, kv } from '../ui/components.js';
import { line } from '../ui/charts.js';
import * as V from '../sim/engine.js';
import { openBuilder } from './agent.js';
import { state } from '../core/store.js';

export const title = 'What if';
let levers = { spendPerDay: 0, extraIncome: 0, savePerMonth: 0, months: 6, oneOff: null }, compareOn = false, extraDays = 0, hpw = 0, hoursLeft = {};
const niceDay = d => { const [y, m, x] = d.split('-'); return `${+x} ${MON[+m - 1]} ${y}`; };
const egp = n => `${Math.round(n).toLocaleString('en-US')} EGP`, short = mk => `${MON[+mk.slice(5) - 1]} ${mk.slice(0, 4)}`;

function form(T) {
  const next = []; for (let i = 1, d = new Date(T + 'T00:00:00Z'); i <= 12; i++) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1)); next.push(x.toISOString().slice(0, 7)); }
  return `<form id="sim-form" class="col" style="gap:10px">
    <label class="field"><span>Spend per day, more or less (EGP)</span><input class="input" type="number" name="spendPerDay" min="-2000" max="2000" step="10" value="${esc(levers.spendPerDay)}"></label>
    <label class="field"><span>Extra money in each month (EGP)</span><input class="input" type="number" name="extraIncome" min="0" step="100" value="${esc(levers.extraIncome)}"></label>
    <label class="field"><span>Move to savings each month (EGP)</span><input class="input" type="number" name="savePerMonth" min="0" step="100" value="${esc(levers.savePerMonth)}"></label>
    <div class="row nowrap" style="gap:8px"><label class="field grow"><span>One-off cost (EGP)</span><input class="input" type="number" name="oneAmount" min="0" step="100" value="${esc(levers.oneOff?.amount || '')}" placeholder="0"></label>
      <label class="field grow"><span>In</span><select class="input" name="oneMk">${next.map(k => `<option value="${k}" ${levers.oneOff?.mk === k ? 'selected' : ''}>${short(k)}</option>`).join('')}</select></label></div>
    <label class="field"><span>Months ahead</span><select class="input" name="months">${[3, 6, 9, 12].map(n => `<option ${levers.months === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="row nowrap sm" style="gap:8px"><input type="checkbox" name="compare" ${compareOn ? 'checked' : ''}> Compare with no changes</label>
    <button class="btn ghost sm" type="button" data-act="sim-reset">Reset the levers</button></form>`;
}
function result(S, T) {
  const r = V.simulate(S, T, levers), base = compareOn ? V.simulate(S, T, { months: levers.months }) : null, last = r.months.at(-1);
  const series = [{ vals: r.months.map(m => m.end), color: 'var(--blue)' }, ...(base ? [{ vals: base.months.map(m => m.end), color: 'var(--ink-2)' }] : [])];
  const head = r.short ? banner('alert', `Money runs short in ${r.months.find(m => m.mk === r.short).label}`, 'At this pace the month ends below zero. Try a lever, or move the one-off cost.', '', 'warn')
    : r.shortMaybe ? banner('info', 'Tight in a fast month', `If you spend like your fastest recent month, ${r.months.find(m => m.mk === r.shortMaybe).label} could end below zero.`, '', '') : '';
  return head + card('Money at the end of each month', `${line(series, r.months.map(m => short(m.mk)), { label: 'Money at the end of each month', fmt: v => Math.round(v).toLocaleString('en-US') })}
    ${base ? `<p class="xs mute">Blue: with your changes. Grey: no changes. Difference at the end: ${egp(last.end - base.months.at(-1).end)}.</p>` : ''}
    <div style="overflow-x:auto;margin-top:10px"><table class="sm" style="width:100%;border-collapse:collapse;white-space:nowrap"><thead><tr><th align="left">Month</th><th align="right">In</th><th align="right">Payments</th><th align="right">Spending</th><th align="right">To savings</th><th align="right">End</th><th align="right">Range</th></tr></thead><tbody>
    ${r.months.map(m => `<tr style="border-top:1px solid var(--line)"><td>${esc(m.label)}</td><td align="right">${egp(m.income)}</td><td align="right">${egp(m.payments)}</td><td align="right">${egp(m.spend + m.oneOff)}${m.oneOff ? ' *' : ''}</td><td align="right">${egp(m.toSavings)}</td><td align="right"><b>${egp(m.end)}</b></td><td align="right" class="mute">${egp(m.low)} to ${egp(m.high)}</td></tr>`).join('')}</tbody></table></div>
    ${r.months.some(m => m.oneOff) ? '<p class="xs mute">* includes the one-off cost.</p>' : ''}
    ${kv('Savings at the end', egp(r.savingsEnd))}${r.notes.map(n => `<p class="xs mute">${esc(n)}</p>`).join('')}`, { icon: 'trend', id: 'sim-result' });
}
function goals(S, T) {
  const gs = Object.values(S.goals || {}).filter(g => +g.target > 0); if (!gs.length) return '';
  return card('Savings goals at this pace', gs.map(g => { const w = V.goalWhatIf(g, T, levers.savePerMonth);
    return `<div class="item col" style="align-items:stretch"><b>${esc(g.name)}</b><p class="sm" style="margin:2px 0 0">${w.done ? 'Already reached.' : `${egp(w.left)} to go.${w.need ? ` By its date it needs about ${egp(w.need)} a month.` : ''} ${levers.savePerMonth > 0 ? (w.reach ? `At ${egp(levers.savePerMonth)} a month it's reached in ${esc(short(w.reach))}.` : '') : 'Set a monthly amount to see when it\u2019s reached.'}`}</p></div>`; }).join(''), { icon: 'target' });
}
function toAgent(S, T) {
  const d = V.agentDrafts(S, T, levers); if (!d.length) return '';
  return card('Keep this in mind', d.map((x, i) => `<div class="item col" style="align-items:stretch"><b>${esc(x.auto.name)}</b><p class="sm" style="margin:2px 0 6px">${esc(x.why)} A reminder, not a change to your money.</p>
    <div class="row"><button class="btn ghost sm" type="button" data-act="sim-agent" data-i="${i}">Set up a reminder</button></div></div>`).join('') + '<p class="xs mute">Opens the automation builder with this filled in. Nothing is saved until you check it and tap Save.</p>', { icon: 'spark', id: 'sim-agent' });
}
function time(S, T) {
  const w = V.countdownWhatIf(S, T, extraDays); if (!w) return '';
  const moved = w.extraDays !== 0;
  return card('If your end date moves', `<form id="sim-cd" class="col" style="gap:10px"><label class="field"><span>Days added, or taken off with a minus</span><input class="input" type="number" name="extraDays" min="-60" max="120" step="1" value="${esc(w.extraDays)}"></label></form>
    ${kv('End date', moved ? `${esc(niceDay(w.to))} <span class="mute">(now ${esc(niceDay(w.from))})</span>` : esc(niceDay(w.from)))}
    ${kv('Days left', moved ? `${w.left} <span class="mute">(now ${w.leftBefore})</span>` : String(w.left))}
    ${kv('Long days left', moved ? `${w.longDaysLeft} <span class="mute">(now ${w.longDaysBefore})</span>` : String(w.longDaysLeft))}
    <p class="xs mute">Counted the same way as your countdown on Today. Your real date doesn't change.</p>`, { icon: 'flag', id: 'sim-time' });
}
function learn(S, T) {
  const items = (S.learning || []).filter(x => x.status !== 'done' && (+x.progress || 0) < 1); if (!items.length) return '';
  const r = V.learningWhatIf(items, T, hpw, hoursLeft), by = Object.fromEntries(r.map(x => [x.id, x]));
  return card('Learning at this pace', `<form id="sim-learn" class="col" style="gap:10px"><label class="field"><span>Hours a week you can give</span><input class="input" type="number" name="hpw" min="0" max="80" step="0.5" value="${esc(hpw || '')}" placeholder="0"></label>
    ${items.map(x => `<label class="field"><span>${esc(x.name)}: hours left</span><input class="input" type="number" name="h-${esc(x.id)}" min="0" max="500" step="1" value="${esc(hoursLeft[x.id] || '')}" placeholder="Your guess"></label>
      <p class="sm" style="margin:-4px 0 0">${by[x.id]?.date ? `Done around ${esc(niceDay(by[x.id].date))}` : hpw ? 'Type the hours left to see a date.' : 'Set hours a week to see a date.'}</p>`).join('')}</form>
    <p class="xs mute">One after another, in this order. Only the hours you type are used.</p>`, { icon: 'book', id: 'sim-learning' });
}
export function render(S) {
  const T = today();
  return pageHead('What if', 'Preview of V6 \u00b7 sample data only', '<a class="btn ghost" href="#/you">' + icon('back') + ' You</a>')
    + banner('info', 'Preview', 'Try changes and see the months ahead. Nothing here is saved to your records, and it is a projection, not advice.')
    + `<div class="grid">${card('Levers', form(T), { icon: 'gear' })}${result(S, T)}${goals(S, T)}${toAgent(S, T)}${time(S, T)}${learn(S, T)}</div>`;
}
function rerender() { dispatchEvent(new Event('hashchange')); }
export function bind(root) {
  const f = root.querySelector('#sim-form'); if (!f) return;
  f.onchange = () => { const e = f.elements, n = k => +e.namedItem(k).value || 0, amt = n('oneAmount');
    levers = V.cleanLevers({ spendPerDay: n('spendPerDay'), extraIncome: n('extraIncome'), savePerMonth: n('savePerMonth'), months: n('months'), oneOff: amt > 0 ? { mk: e.namedItem('oneMk').value, amount: amt } : null });
    compareOn = e.namedItem('compare').checked; rerender(); };
  const c = root.querySelector('#sim-cd'); if (c) c.onchange = () => { extraDays = Math.round(Math.max(-60, Math.min(120, +c.elements.namedItem('extraDays').value || 0))); rerender(); };
  const l = root.querySelector('#sim-learn'); if (l) l.onchange = () => { hpw = Math.max(0, Math.min(80, +l.elements.namedItem('hpw').value || 0));
    hoursLeft = {}; for (const el of l.elements) if (el.name?.startsWith('h-') && +el.value > 0) hoursLeft[el.name.slice(2)] = Math.min(500, +el.value); rerender(); };
}
export const actions = { 'sim-agent': el => { const x = V.agentDrafts(state(), today(), levers)[+el.dataset.i]; if (x) openBuilder(structuredClone(x.auto)); },
  'sim-reset': () => { levers = { spendPerDay: 0, extraIncome: 0, savePerMonth: 0, months: 6, oneOff: null }; compareOn = false; extraDays = 0; hpw = 0; hoursLeft = {}; rerender(); } };
