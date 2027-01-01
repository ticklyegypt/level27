// Pod log: puffs a day from the counter readings. Neutral on purpose: no XP, badges or streaks.
export function podReadings(days) { return Object.values(days).filter(d => d.date && d.pod != null).sort((a, b) => a.date < b.date ? -1 : 1); }
/** Puffs for each day with a reading after the first. A lower reading means a new pod, so the count is the reading itself. */
export function podByDay(days) { const r = podReadings(days), o = {}; r.forEach((d, i) => { if (!i) return; const v = d.pod - r[i - 1].pod; o[d.date] = v >= 0 ? v : d.pod; }); return o; }
