// Habit, sleep and streak statistics.
import { addDays, diffDays, monthKey, dow } from '../core/time.js';
import { avg } from '../core/format.js';
export function streaks(days, test, T) {
  const ds = Object.values(days).filter(d => d.date && d.date <= T).sort((a, b) => a.date < b.date ? -1 : 1);
  let best = 0, run = 0, prev = null; for (const d of ds) { if (test(d)) { run = prev && diffDays(prev, d.date) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d.date; } else { run = 0; prev = null; } }
  let cur = 0; for (let x = T; ; x = addDays(x, -1)) { const d = days[x]; if (d && test(d)) cur++; else if (x === T && !(d && d.habitsMarked)) continue; else break; if (cur > 400) break; }
  return { best, current: cur };
}
export function habitStats(days, k, T) {
  const mk = monthKey(T); const inMonth = Object.values(days).filter(d => d.date && monthKey(d.date) === mk && d.habits?.[k]);
  const kept = inMonth.filter(d => d.habits[k] === 'yes').length; const s = streaks(days, d => d.habits?.[k] === 'yes', T);
  return { kept, marked: inMonth.length, consistency: inMonth.length ? kept / inMonth.length : null, ...s };
}
export function sleepStats(days, longDays, T) {
  const d7 = Array.from({ length: 7 }, (_, i) => addDays(T, -i)), d30 = Array.from({ length: 30 }, (_, i) => addDays(T, -i));
  const val = x => days[x]?.sleep ?? null; const w = avg(d7.map(val)), m = avg(d30.map(val));
  const vals = d30.map(val).filter(v => v != null); const sd = vals.length > 2 ? Math.sqrt(avg(vals.map(v => (v - m) ** 2))) : null;
  // Sleep is saved on the morning after the night, so "before a long day" means the day it's saved on is a long day.
  const beforeLong = avg(d30.filter(x => longDays.includes(dow(x))).map(val)), beforeOther = avg(d30.filter(x => !longDays.includes(dow(x))).map(val));
  return { last: val(T), week: w, month: m, consistency: sd, beforeLong, beforeOther, logged: vals.length };
}
