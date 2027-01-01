// The day's summary after the evening check-in: what was done, in numbers, with no penalty for what wasn't.
import { PRAYERS } from './prayers.js';
import { AREA_KEYS } from './xp.js';
export function daySummary(S, T, todayList) {
  const d = S.days[T] || {}, xp = Object.fromEntries(AREA_KEYS.map(k => [k, d.xp?.[k] || 0])), xpTotal = Object.values(xp).reduce((a, b) => a + b, 0);
  const tasksDone = todayList.filter(t => t.done).length, tasksTotal = todayList.length;
  const habitKeys = Object.keys(S.settings.habits || {}), kept = habitKeys.filter(k => d.habits?.[k] === 'yes').length;
  const prayers = (d.prayers || []).filter(p => PRAYERS.includes(p)).length, goal = S.settings.waterGoal || 8;
  const spends = d.spends || [], spent = spends.reduce((a, x) => a + (+x.a || 0), 0);
  // Completion: the share done of each part that applies today, averaged. Parts with nothing to do don't count.
  const parts = [tasksTotal ? tasksDone / tasksTotal : null, prayers / 5, habitKeys.length ? kept / habitKeys.length : null, Math.min(1, (d.water || 0) / goal), d.checked ? 1 : 0].filter(x => x != null);
  const pc = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
  return { xp, xpTotal, tasksDone, tasksTotal, habits: { kept, of: habitKeys.length }, prayers, water: d.water || 0, waterGoal: goal, spent, spendCount: spends.length, moneyLeft: d.moneyLeft ?? null, sleep: d.sleep ?? null, checked: !!d.checked, pc, note: d.note || '', improve: d.improve || '' };
}
/** A kind line for the summary. It never scolds. */
export function summaryLine(s) {
  if (s.pc >= 0.85) return 'A full day. Well done.';
  if (s.pc >= 0.6) return 'A good day. The rest can wait for tomorrow.';
  if (s.pc >= 0.3) return 'Some of it got done, and that counts.';
  return 'Today was a quiet one. Tomorrow starts fresh.';
}
