// Today's A4 paper: one printable page with the day's plan, prayer times, water, habits and space to write.
import { state } from '../core/store.js';
import { niceDate, hm } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { prayerTimes, PRAYERS } from '../calc/prayers.js';
import { service } from '../calc/service.js';
import { todayList, dayType, planFor } from '../screens/shared.js';
export function paperHTML(T) {
  const S = state(), list = todayList(), main = list.find(t => t.main) || list[0], rest = list.filter(t => t !== main), p = prayerTimes(S.settings.city, T), sv = service(S.settings.countdown, S.settings.longDays || [], T), plan = planFor(T);
  const box = '<span class="pbox"></span>';
  return `<article class="paper"><header><div><b class="brand">LEVEL 27</b><h1>${esc(niceDate(T))}, ${T.slice(0, 4)}</h1><p>${esc(dayType(T))}${sv && sv.left >= 0 ? ` · ${sv.left} days left · ${Math.round(sv.pc * 100)}% done` : ''}</p></div></header>
  <section><h2>Main priority</h2><div class="pline big">${box}${esc(main?.title || '')}</div></section>
  <section><h2>Tasks</h2>${rest.slice(0, 7).map(t => `<div class="pline">${box}${esc(t.title)}</div>`).join('')}${Array.from({ length: Math.max(0, 5 - rest.length) }, () => `<div class="pline">${box}</div>`).join('')}</section>
  <div class="pcols"><section><h2>Prayers</h2>${PRAYERS.map(k => `<div class="pline">${box}${k} <span class="pmute">${hm(p[k])}</span></div>`).join('')}</section><section><h2>Body</h2><div class="pline">${box}${esc(plan.n)}</div><div class="pline">Water ${Array.from({ length: S.settings.waterGoal || 8 }, () => '<span class="pdrop"></span>').join('')}</div><div class="pline">Sleep ____ h · Steps ______</div>${Object.values(S.settings.habits || {}).map(n => `<div class="pline">${box}${esc(n)}</div>`).join('')}</section></div>
  <section><h2>Spending</h2>${Array.from({ length: 4 }, () => '<div class="pline">__________________________ &nbsp; ________ EGP</div>').join('')}</section>
  <section><h2>Notes</h2>${Array.from({ length: 5 }, () => '<div class="pline rule"></div>').join('')}</section></article>`;
}
export function printPaper(T) { const host = document.getElementById('print'); host.innerHTML = paperHTML(T); document.body.classList.add('printing'); const done = () => { document.body.classList.remove('printing'); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); window.print(); }
