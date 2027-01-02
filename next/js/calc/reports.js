// Date-bounded, read-only summaries. Cairo dates; no personal data is sent elsewhere.
import { addDays, dow, diffDays, monthKey, prevMonth, daysInMonth, range } from '../core/time.js';
import { AREAS } from './xp.js';
import { trainedOn } from './training.js';
import { monthMoney, moneyLeft } from './money.js';
import { counts } from './taskops.js';
const total=(xs,fn)=>xs.reduce((n,x)=>n+(Number(fn(x))||0),0);
const between=(x,a,b)=>typeof x==='string'&&x>=a&&x<=b;
export function periodReport(S,from,to){
  const dates=range(from,Math.max(0,diffDays(from,to)+1)), ds=dates.map(x=>S.days?.[x]).filter(Boolean), ts=Object.values(S.tasks||{}).filter(counts);
  const ls=(S.learning||[]).filter(x=>x.status==='done'&&between(x.doneDate,from,to));
  const steps=Object.values(S.career||{}).filter(x=>x.done&&between(x.doneDate,from,to));
  const xp=Object.fromEntries(Object.keys(AREAS).map(k=>[k,total(ds,d=>d.xp?.[k])]));
  const sleeps=ds.filter(d=>Number.isFinite(d.sleep)), watch=ds.filter(d=>Number.isFinite(d.steps));
  const habits=Object.keys(S.settings?.habits||{}).map(k=>({name:S.settings.habits[k],kept:ds.filter(d=>d.habits?.[k]==='yes'||d.habits?.[k]===true).length,marked:ds.filter(d=>d.habits?.[k]!=null).length}));
  return {from,to,days:dates.length,logged:ds.length,tasks:ts.filter(t=>t.done&&between(t.doneDate,from,to)).length,checks:ds.filter(d=>d.checked).length,prayers:total(ds,d=>d.prayers?.length),workouts:dates.filter(d=>trainedOn(S,d)).length,spent:total(ds,d=>total(d.spends||[],s=>s.a)),extra:total(ds,d=>total(d.incomes||[],s=>s.a)),xp,xpTotal:total(Object.values(xp),x=>x),learning:ls.length,career:steps.length,habits,sleepAvg:sleeps.length?total(sleeps,d=>d.sleep)/sleeps.length:null,stepsAvg:watch.length?total(watch,d=>d.steps)/watch.length:null,notes:ds.filter(d=>d.weekNote).map(d=>({date:d.date,...d.weekNote}))};
}
export function weeklyReport(S,T){const from=addDays(T,-((dow(T)+1)%7));return {current:periodReport(S,from,T),previous:periodReport(S,addDays(from,-7),addDays(T,-7))};}
export function monthlyReport(S,T){const mk=monthKey(T),pm=prevMonth(mk),prevEnd=pm+'-'+String(Math.min(+T.slice(8),daysInMonth(pm))).padStart(2,'0');const m=monthMoney(S,mk);return {current:periodReport(S,mk+'-01',T),previous:periodReport(S,pm+'-01',prevEnd),money:{income:m.income,extra:m.extra,carry:m.carry,paid:m.paidOwn,spent:m.spent,toSavings:m.toSavings,fromSavings:m.fromSavings,expected:m.expected,left:moneyLeft(m)}};}
