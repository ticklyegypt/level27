// Personal insights: a local rules engine. Each rule reads stored data only, says what it's based on,
// and stays quiet when there isn't enough data. At most 3 show, and a dismissed one stays hidden that week.
import { addDays, lastN, monthKey, prevMonth, isoWeek, dow } from '../core/time.js';
import { sum, avg, fmt } from '../core/format.js';
import { monthMoney, spendsIn, catOf, goalPlan } from './money.js';
import { sleepStats } from './stats.js';
import { programOn, trainedOn, doneSessions } from './training.js';
import { isActive, counts } from './taskops.js';

const tasksDoneIn = (tasks, ds) => Object.values(tasks).filter(t => counts(t) && t.done && t.doneDate && ds.includes(t.doneDate)).length;
const RULES = [
  (S,T) => { const ds=lastN(7,addDays(T,-1)); const known=ds.filter(d=>S.days[d]); if(known.length<5) return null; const checked=known.filter(d=>S.days[d].checked).length; if(checked>=known.length-1)return null;
    return {id:'evening-check',area:'mind',title:`Evening check-ins recorded on ${checked} of ${known.length} logged days.`,detail:'Open the evening check whenever it works for your day. A skipped day does not erase progress.',basis:'Recorded days in the previous seven days'}; },
  (S,T) => { const steps=Object.values(S.career||{}).filter(c=>!c.done&&c.week===isoWeek(T)); if(!steps.length)return null; return {id:'current-career-step',area:'career',title:'A career step is still open this week.',detail:'Review the step in You and choose whether to keep it or reschedule it.',basis:'Your current weekly career step'}; },
  (S, T) => { const w1 = lastN(7, T), w0 = lastN(7, addDays(T, -7)); if (S.settings.created > w0[0]) return null; const a = tasksDoneIn(S.tasks, w1), b = tasksDoneIn(S.tasks, w0); if (a === b || a + b < 4) return null;
    return { id: 'tasks-week', area: 'mind', title: a > b ? `You finished ${a} tasks this week, up from ${b}.` : `You finished ${a} tasks this week, down from ${b}.`, detail: a > b ? 'Whatever changed this week is worth keeping.' : 'A lighter week happens. Picking one main thing each day may help.', basis: 'Tasks ticked in the last 14 days' }; },
  (S, T) => { const od = Object.values(S.tasks).filter(t => isActive(t) && !t.done && !t.dropped && t.date && t.date < T); if (od.length < 3) return null; const by = {}; od.forEach(t => by[t.area || 'mind'] = (by[t.area || 'mind'] || 0) + 1); const [area, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0]; if (n / od.length < 0.6) return null;
    return { id: 'overdue-area', area, title: `${n} of your ${od.length} overdue tasks are ${area} tasks.`, detail: 'Moving them to one set day, or letting some go, can clear the list.', basis: 'Open tasks with a past date' }; },
  (S, T) => { const mk = monthKey(T), pm = prevMonth(mk); const cur = spendsIn(S.days, mk), prev = spendsIn(S.days, pm); if (!prev.length || cur.length < 3) return null; const dom = +T.slice(8);
    const by = (a, c) => sum(a.filter(x => catOf(x)[0] === c).map(x => x.a)); const rows = ['food', 'transport', 'shopping', 'fun', 'bills', 'other'].map(c => ({ c, now: by(cur, c), before: by(prev.filter(x=>Number(x.date.slice(8))<=dom), c) })).filter(r => r.before > 0 && r.now > r.before * 1.3 && r.now - r.before >= 300).sort((a, b) => (b.now - b.before) - (a.now - a.before));
    if (!rows.length) return null; const r = rows[0]; const name = catOf({ c: r.c })[1].toLowerCase();
    return { id: 'cat-up-' + r.c, area: 'money', title: `You've spent ${fmt(r.now)} EGP on ${name} so far, about ${fmt(r.now - r.before)} more than at this point last month.`, detail: 'Worth a look before the month ends.', basis: 'Spends logged this month and last month' }; },
  (S, T) => { const mm = monthMoney(S, monthKey(T)); if (mm.left == null || mm.total <= 0) return null; const gap = mm.expected - mm.left; if (gap < Math.max(200, mm.total * 0.1)) return null;
    return { id: 'gap', area: 'money', title: `Your reported balance is ${fmt(gap)} EGP below what your logs add up to.`, detail: 'Some spends may not be logged yet.', basis: 'Your last report compared with logged spends' }; },
  (S, T) => { const g = Object.values(S.goals).map(x => ({ ...x, ...goalPlan(x, T) })).filter(x => x.target && x.pc >= 0.8 && x.pc < 1).sort((a, b) => b.pc - a.pc)[0]; if (!g) return null;
    return { id: 'goal-near-' + g.name, area: 'money', title: `You're ${Math.round(g.pc * 100)}% of the way to ${g.name}.`, detail: `${fmt(g.left)} EGP to go.`, basis: 'Your saving goals' }; },
  (S, T) => { const s = sleepStats(S.days, S.settings.longDays || [], T); if (s.logged < 10 || s.beforeLong == null || s.beforeOther == null || Math.abs(s.beforeLong - s.beforeOther) < 0.75) return null;
    return { id: 'sleep-split', area: 'body', title: `You sleep ${s.beforeLong.toFixed(1)} h before ${(S.settings.longLabel || 'long day').toLowerCase()}s and ${s.beforeOther.toFixed(1)} h before other days.`, detail: 'An earlier night before long days could even this out.', basis: 'Sleep logged in the last 30 days' }; },
  (S, T) => { if (!programOn(S)) return null; const wk = lastN(14, addDays(T, -1)), done = wk.filter(x => trainedOn(S, x)).length; if (done >= 3 || doneSessions(S).length < 2) return null;
    return { id: 'train-' + isoWeek(T), area: 'body', title: `You trained on ${done} day${done === 1 ? '' : 's'} in the last two weeks.`, detail: 'Your plan simply carries on from the next session. Moving a session to a day that suits you is fine.', basis: 'Sessions in the last 14 days' }; },
  (S) => { const learn = (S.learning || []).filter(l => l.status === 'done').length, proj = (S.careerItems || []).filter(c => c.kind === 'project').length; if (learn < 3 || proj) return null;
    return { id: 'career-project', area: 'career', title: `You've finished ${learn} learning items but no practical project yet.`, detail: 'One small project turns learning into something you can show.', basis: 'Your learning and career lists' }; },
];
export function insights(S, T, dismissed = []) {
  const hidden = new Set(dismissed.filter(d => d.week === isoWeek(T)).map(d => d.id));
  const all = RULES.map(r => { try { return r(S, T); } catch { return null; } }).filter(Boolean);
  const daysLogged = Object.values(S.days).filter(d => d.date <= T).length;
  return { items: all.filter(x => !hidden.has(x.id)).slice(0, 3), total: all.length, enough: daysLogged >= 7, daysLogged };
}
