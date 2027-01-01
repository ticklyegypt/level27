// Dates refer to Cairo calendar days. The previous night's sleep belongs to its wake date.
import { addDays } from '../core/time.js';
export const morningDates = date => ({ wake: date, steps: addDays(date, -1) });
export function parseMorning(fields) {
  const number = v => String(v ?? '').trim() === '' ? null : Number(v);
  const sleep = number(fields.sleep), steps = number(fields.steps), rhr = number(fields.rhr);
  if (sleep != null && !(sleep >= 0 && sleep <= 24)) return { error: 'Check the sleep entry (0–24 hours).' };
  if (steps != null && !(Number.isInteger(steps) && steps >= 0 && steps <= 100000)) return { error: 'Check the steps entry (0–100,000 whole steps).' };
  if (rhr != null && !(Number.isInteger(rhr) && rhr > 0 && rhr <= 300)) return { error: 'Check the resting heart rate entry (whole beats per minute).' };
  return { sleep, steps, rhr };
}
export function saveMorning(S, date, values, now = Date.now()) {
  const dates = morningDates(date);
  const get = key => S.days[key] ||= { date: key, xp: {}, prayers: [], spends: [], habits: {}, water: 0 };
  const d = get(dates.wake);
  const record = (row, key, value, points = 0) => {
    if (value == null) return;
    if (row[key] == null && points) { row.xp ||= {}; row.xp.body = (row.xp.body || 0) + points; }
    row[key] = value;
  };
  record(d, 'sleep', values.sleep == null ? null : Math.round(values.sleep * 2) / 2, 5);
  record(d, 'rhr', values.rhr);
  if (values.steps != null) record(get(dates.steps), 'steps', values.steps, 5);
  d.morningChecked = true;
  d.morningCheckedAt = now;
}
