// Service countdown: days, blocks of long days, service days done and left, milestones and a monthly breakdown.
import { addDays, diffDays, dow, monthKey } from '../core/time.js';
export function service(cd, longDays, T) {
  if (!cd?.date) return null;
  const isLong = x => longDays.includes(dow(x));
  const left = diffDays(T, cd.date);
  let usual = 0; if (cd.started && cd.from) for (let x = cd.from; x < T; x = addDays(x, 1)) if (isLong(x)) usual++;
  let extra = 0; for (const e of cd.extra || []) { if (!e.from || !e.to) continue; for (let x = e.from; x <= e.to && x < T; x = addDays(x, 1)) { const w = dow(x); if (w !== 5 && !longDays.includes(w)) extra++; } }
  const future = []; for (let x = T; x < cd.date; x = addDays(x, 1)) if (isLong(x)) future.push(x);
  const served = usual + extra, total = served + future.length;
  const blocks = []; for (const x of future) { const b = blocks.at(-1); if (b && diffDays(b[1], x) === 1) b[1] = x; else blocks.push([x, x]); }
  const pastBlocks = []; if (cd.from) for (let x = cd.from; x < T; x = addDays(x, 1)) if (isLong(x)) { const b = pastBlocks.at(-1); if (b && diffDays(b[1], x) === 1) b[1] = x; else pastBlocks.push([x, x]); }
  const startFrom = cd.from || T, spanAll = Math.max(1, diffDays(startFrom, cd.date));
  const calendarPc = Math.max(0, Math.min(1, 1 - left / spanAll));
  const servicePc = cd.started && total ? served / total : null;
  const milestones = [25, 50, 75, 90].map(p => { const need = Math.ceil(total * p / 100) - served; return { p, date: need <= 0 ? null : future[need - 1] || null }; });
  const byMonth = {}; for (const x of future) { const k = monthKey(x); byMonth[k] = (byMonth[k] || 0) + 1; }
  return { left, weeks: left / 7, usual, extra, served, total, futureDays: future.length, blocks, pastBlocks, calendarPc, servicePc, pc: servicePc ?? calendarPc, milestones, byMonth };
}
