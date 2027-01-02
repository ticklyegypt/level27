// Ideas for today. Six of them, built from what the day is, what's unfinished, goals, training, career, money and the
// last two weeks. The list is fixed the first time it's shown and stays the same until you ask for different ones.
import { dow, isoWeek, monthKey, addDays, lastN, diffDays } from '../core/time.js';
import { AREAS } from './xp.js';
import { PRAYERS } from './prayers.js';
import { incomeOf, monthMoney, goalBalance } from './money.js';
import { effDate, isOpen } from './plan.js';
import { programOn, upcoming, trainedOn } from './training.js';
import { isActive } from './taskops.js';
const POOL = { body: ['Walk until you reach 8,000 steps', 'Do 10 minutes of stretching before bed', 'Sleep by 11 PM tonight', 'Take the stairs whenever you can'],
  faith: ['Spend 10 quiet minutes after a prayer', 'Make a short dua for someone you love', 'Read one page of Quran after Fajr'],
  mind: ['No phone for the first 30 minutes after waking', 'Breathe for 2 minutes when you feel rushed', 'Write down three things that went well today', 'Clear your Inbox: a day for each item, or let it go'],
  money: ['Log every spend today, even small ones', 'Check your Ice box before you buy anything', 'Look at what you already own before shopping'],
  career: ['Read about one job field for 20 minutes', 'Update one line of your CV', 'Message one person who works in a field you like', 'Watch one short lesson on a skill you want'] };
function seeded(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507), h = Math.imul(h ^ (h >>> 13), 3266489909), (h ^= h >>> 16) >>> 0) / 4294967296); }
/** Build a fresh list. exclude: titles already shown today, so "Different ideas" really gives different ones. */
export function buildSuggestions(S, T, { long = false, seed = 0, exclude = [] } = {}) {
  const d = S.days[T] || {}, rnd = seeded(T + ':' + seed), out = [], ex = new Set(exclude.map(x => x.toLowerCase()));
  const ts = Object.entries(S.tasks || {}).map(([id, t]) => ({ id, ...t })).filter(isActive);
  const planned = new Set(ts.filter(t => isOpen(t) && effDate(t, T) === T).map(t => t.title.toLowerCase()));
  const add = (o) => { const k = o.title.toLowerCase(); if (!ex.has(k) && !planned.has(k) && !out.some(x => x.title.toLowerCase() === k)) out.push({ id: o.taskId || o.title, kind: o.taskId ? 'task' : 'new', ...o }); };
  // What the day asks for
  const wk = isoWeek(T), cs = Object.values(S.career || {}).find(c => c.week === wk && !c.done); if (cs) add({ title: cs.step, area: 'career', why: "This week's career step" });
  if (programOn(S) && !trainedOn(S, T) && upcoming(S, T, 1, x => (S.settings.longDays || []).includes(dow(x)))[0]?.date === T) add({ title: "Do today's training session", area: 'body', why: 'Next in your program' });
  if (dow(T) === 5 && !d.review) add({ title: 'Do the Friday check-in', area: 'mind', why: 'Friday: plan next week' });
  // Unfinished work: what has waited longest, then the Inbox
  ts.filter(t => isOpen(t) && t.date && t.date < T && !(t.date === T)).sort((a, b) => (a.first || a.date).localeCompare(b.first || b.date)).slice(0, 1).forEach(t => add({ title: t.title, area: t.area || 'mind', why: `Waiting since ${diffDays(t.first || t.date, T)} days`, taskId: t.id }));
  ts.filter(t => isOpen(t) && !t.date).slice(0, 1).forEach(t => add({ title: t.title, area: t.area || 'mind', why: 'From your Inbox', taskId: t.id }));
  // Money: an unsettled payment, the month's figure, a savings goal, the Ice box
  const mk = monthKey(T), mm = monthMoney(S, mk);
  if (!incomeOf(S.months, mk)) add({ title: 'Enter the money you have this month', area: 'money', why: 'New month' });
  const due = mm.unpaid?.filter(x => x.dueDay && x.dueDay >= +T.slice(8) && x.dueDay - +T.slice(8) <= 5).sort((a, b) => a.dueDay - b.dueDay)[0]; if (due) add({ title: `Settle ${due.name}`, area: 'money', why: `Due on the ${due.dueDay}th` });
  const goal = Object.values(S.goals || {}).filter(g => g.target && goalBalance(g) < g.target).sort((a, b) => (a.order ?? 9) - (b.order ?? 9))[0]; if (goal) add({ title: `Put something toward ${goal.name}`, area: 'money', why: `${Math.round(goalBalance(goal) / goal.target * 100)}% of your goal` });
  const ice = Object.values(S.ice || {}).find(x => x.status === 'wait' && x.until <= T); if (ice) add({ title: `Decide on ${ice.name}: buy it or let it go`, area: 'money', why: 'Its wait is over' });
  // The last two weeks: the habit kept least, a prayer often missed, water below the goal
  const L14 = lastN(14, addDays(T, -1)).map(x => S.days[x]).filter(Boolean);
  if (L14.length >= 5) {
    const hs = Object.entries(S.settings.habits || {}).map(([k, n]) => [n, L14.filter(x => x.habits?.[k] === 'yes').length / L14.length]).sort((a, b) => a[1] - b[1])[0];
    if (hs && hs[1] < 0.7) add({ title: "Take a moment to review your habits", area: 'mind', why: `Kept ${Math.round(hs[1] * 14)} of the last 14 days` });
    const pm = PRAYERS.map(p => [p, L14.filter(x => (x.prayers || []).includes(p)).length]).sort((a, b) => a[1] - b[1])[0];
    if (pm && pm[1] < L14.length * 0.8) add({ title: `Pray ${pm[0]} on time today`, area: 'faith', why: `Marked ${pm[1]} of the last ${L14.length} days` });
    const wa = L14.reduce((a, x) => a + (x.water || 0), 0) / L14.length, g = S.settings.waterGoal || 8;
    if (wa < g - 0.5) add({ title: `Drink all ${g} glasses of water`, area: 'body', why: `About ${wa.toFixed(1)} a day lately` });
  }
  // A goal from Vision, and a few from the pool to fill up to six
  const v = Object.values(S.vision || {}).find(x => x.plan); if (v && long) add({ title: v.plan.replace(/^If /, 'If ').slice(0, 120), area: 'mind', why: `For "${v.title}"` });
  const areas = long ? ['faith', 'body', 'mind', 'faith', 'mind', 'body'] : ['body', 'faith', 'mind', 'money', 'career', 'mind', 'body'];
  for (let i = 0; out.length < 12 && i < 40; i++) { const a = areas[i % areas.length], pool = POOL[a]; add({ title: pool[Math.floor(rnd() * pool.length)], area: a, why: long ? `Light ${AREAS[a].toLowerCase()} idea` : AREAS[a] }); }
  // On a long day, lighter ideas first; otherwise keep the order above (what the day asks for first)
  // Long days get fewer ideas (3), lighter ones first; other days get six
  const six = (long ? [...out.filter(x => ['faith', 'body', 'mind'].includes(x.area)), ...out.filter(x => !['faith', 'body', 'mind'].includes(x.area))] : out).slice(0, long ? 3 : 6);
  return six.map(x => ({ ...x, state: '' }));
}
