// Dates refer to Cairo calendar days. The previous night's sleep belongs to its wake date.
import { addDays, dow } from '../core/time.js';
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

// Weekly wellbeing uses the same Saturday–Friday weeks as the Friday review.
export const wellbeingWeek = date => addDays(date, -((dow(date) + 1) % 7));
export const wellbeingFields = {
  sleep: ['Sleep felt', ['Restful', 'Mixed', 'Not restful']],
  energy: ['Energy during the week', ['Steady', 'Mixed', 'Low']],
  recovery: ['Rest and recovery', ['Enough rest', 'Mixed', 'Could use more rest']],
  mood: ['Overall wellbeing', ['Good', 'Mixed', 'Difficult']]
};
export function wellbeingHistory(S) {
  return Object.entries(S.weeks || {}).filter(([date, w]) => /^\d{4}-\d{2}-\d{2}$/.test(date) && w?.wellbeing?.savedAt).sort(([a], [b]) => b.localeCompare(a));
}
export function wellbeingWeeks(S, date) {
  const current = wellbeingWeek(date);
  return [...new Set([...Array.from({length: 12}, (_, i) => addDays(current, -7 * i)), ...wellbeingHistory(S).map(([week]) => week).filter(week => week <= current)])].sort().reverse();
}
export function saveWellbeing(S, week, input, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || dow(week) !== 6) throw new Error('Choose a valid week.');
  const values = {};
  for (const [key, [, options]] of Object.entries(wellbeingFields)) {
    const value = input[key] || '';
    if (value && !options.includes(value)) throw new Error('Choose one of the available responses.');
    values[key] = value;
  }
  values.note = String(input.note || '').trim().slice(0, 500);
  if (![...Object.values(values)].some(Boolean)) throw new Error('Add at least one response, or leave the check-in for later.');
  S.weeks ||= {};
  const row = S.weeks[week] ||= { start: week };
  row.wellbeing = { ...row.wellbeing, ...values, savedAt: now };
}
