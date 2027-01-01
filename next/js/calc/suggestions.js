// Ideas for today: rules first, then a seeded pick from a pool, so the list stays the same until you ask for different ones.
import { dow, isoWeek, monthKey } from '../core/time.js';
import { AREAS } from './xp.js';
import { incomeOf } from './money.js';
const POOL = { body: ['Walk until you reach 8,000 steps', 'Do 10 minutes of stretching before bed', 'Drink all 8 glasses of water', 'Sleep by 11 PM tonight', 'Take the stairs whenever you can'],
  faith: ['Pray all five prayers on time', 'Pray one prayer at the mosque', 'Spend 10 quiet minutes after a prayer', 'Make a short dua for someone you love'],
  mind: ['No phone for the first 30 minutes after waking', 'Breathe for 2 minutes when you feel rushed', 'Write down three things that went well today', 'Clear your Inbox: a day for each item, or let it go'],
  money: ['Log every spend today, even small ones', 'Check your Ice box before you buy anything', 'Look at what you already own before shopping'],
  career: ['Read about one job field for 20 minutes', 'Update one line of your CV', 'Message one person who works in a field you like', 'Watch one short lesson on a skill you want'] };
function seeded(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507), h = Math.imul(h ^ (h >>> 13), 3266489909), (h ^= h >>> 16) >>> 0) / 4294967296); }
export function suggestions(S, T, isLong) {
  const d = S.days[T] || {}, rnd = seeded(T + ':' + (d.sugSeed || 0)), pick = a => a[Math.floor(rnd() * a.length)], out = [];
  const add = (title, area, why) => { if (!out.some(x => x.title === title)) out.push({ id: title, title, area, why }); };
  const wk = isoWeek(T), cs = Object.values(S.career || {}).find(c => c.week === wk && !c.done); if (cs) add(cs.step, 'career', "This week's career step");
  if ((S.settings.trainDays || []).includes(dow(T)) && !d.workout?.done) add("Do today's workout", 'body', 'Training day');
  if (dow(T) === 5) add('Do the Friday check-in', 'mind', 'Friday');
  if (!incomeOf(S.months, monthKey(T))) add('Enter the money you have this month', 'money', 'New month');
  const ice = Object.values(S.ice).find(x => x.status === 'wait' && x.until <= T); if (ice) add(`Decide on ${ice.name}: buy it or let it go`, 'money', 'Its wait is over');
  Object.values(S.tasks).filter(t => !t.date && !t.done && !t.dropped).slice(0, 2).forEach(t => add(t.title, t.area || 'mind', 'From your Inbox'));
  (isLong ? ['faith', 'body', 'mind'] : ['body', 'faith', 'mind', 'money', 'career']).forEach(a => add(pick(POOL[a]), a, AREAS[a]));
  const have = new Set(Object.values(S.tasks).filter(t => t.date === T).map(t => t.title.toLowerCase())), hid = new Set(d.sugHidden || []);
  return out.filter(x => !have.has(x.title.toLowerCase()) && !hid.has(x.title)).slice(0, isLong ? 4 : 6);
}
