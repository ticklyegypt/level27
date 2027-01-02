// V7 Adaptive Life OS, first part: the app notices patterns in your own records and proposes small
// changes to how it works for you. Pure functions, no screen code. Every proposal:
// - says what it saw, with the counts, and the exact change;
// - changes nothing until you confirm it;
// - is kept in a history with the old value, so Undo puts it back;
// - can be turned down, and a turned-down idea doesn't come back for 30 days.
// Only settings and task days change here. Nothing is deleted, and no health or money advice is given.
import { addDays, diffDays, lastN, dow, DOW as DAYS } from '../core/time.js';
import { waited } from '../calc/plan.js';
import { goalBalance } from '../calc/money.js';

const WINDOW = 28, QUIET_DAYS = 30, MIN_DAYS = 10;
const ad = S => (S.settings.adapt ||= { log: [], declined: {} });
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const mins = s => +s.slice(0, 2) * 60 + +s.slice(3);

// The patterns. Each returns a proposal or null. They only read records.
const RULES = {
  // Evening check-ins are mostly left on long days: a reminder earlier in the day.
  checkinEarlier(S, T) {
    const r = S.settings.reminders?.check; if (!r?.on || !/^\d\d:\d\d$/.test(r.at || '')) return null;
    const long = S.settings.longDays || [], days = lastN(WINDOW, addDays(T, -1)).filter(d => S.days?.[d]);
    const ld = days.filter(d => long.includes(dow(d))), od = days.filter(d => !long.includes(dow(d)));
    if (days.length < MIN_DAYS || ld.length < 4) return null;
    const lDone = ld.filter(d => S.days[d].checked).length, oDone = od.filter(d => S.days[d].checked).length;
    if (lDone / ld.length > 0.5 || (od.length && oDone / od.length - lDone / ld.length < 0.25)) return null;
    const to = hhmm(Math.max(12 * 60, mins(r.at) - 120)); if (to === r.at) return null;
    return { rule: 'checkinEarlier', title: 'Move the evening check-in reminder earlier',
      saw: `On long days you did the evening check-in on ${lDone} of ${ld.length} days, and on ${oDone} of ${od.length} other days, in the last 4 weeks.`,
      change: `Check-in reminder from ${r.at} to ${to}.`, ops: [{ kind: 'setting', path: ['reminders', 'check', 'at'], from: r.at, to }] };
  },
  // Tasks that have waited two weeks or more: back to the Inbox with no day, so Today isn't crowded.
  longWaits(S, T) {
    const ts = Object.values(S.tasks || {}).filter(t => !t.main && waited(t, T) >= 14).sort((a, b) => waited(b, T) - waited(a, T)).slice(0, 5);
    if (!ts.length) return null;
    return { rule: 'longWaits', title: ts.length === 1 ? 'Send a task that keeps moving back to the Inbox' : `Send ${ts.length} tasks that keep moving back to the Inbox`,
      saw: ts.map(t => `"${t.title}" has moved for ${waited(t, T)} days.`).join(' '),
      change: `${ts.length === 1 ? 'It goes' : 'They go'} to the Inbox with no day, to plan again when it suits you. Nothing is deleted.`,
      ops: ts.map(t => ({ kind: 'taskDay', id: t.id, from: t.date, to: null })) };
  },
  // The weekly review keeps being done on another day than its reminder: move the reminder to that day.
  reviewDay(S, T) {
    const r = S.settings.reminders?.review; if (!r?.on || !Number.isInteger(r.day)) return null;
    const done = Object.values(S.weeks || {}).map(w => w.setOn).filter(d => typeof d === 'string' && d < T && d >= addDays(T, -70)).sort().slice(-6);
    if (done.length < 4) return null;
    const count = {}; for (const d of done) count[dow(d)] = (count[dow(d)] || 0) + 1;
    const [best, n] = Object.entries(count).sort((a, b) => b[1] - a[1])[0], day = +best;
    if (day === r.day || n < Math.ceil(done.length * 0.75)) return null;
    return { rule: 'reviewDay', title: `Move the weekly review reminder to ${DAYS[day]}`,
      saw: `You did ${n} of your last ${done.length} weekly reviews on a ${DAYS[day]}, and the reminder comes on ${DAYS[r.day]}.`,
      change: `Weekly review reminder from ${DAYS[r.day]} to ${DAYS[day]}, same time.`, ops: [{ kind: 'setting', path: ['reminders', 'review', 'day'], from: r.day, to: day }] };
  },
  // A savings goal with a date, and its reminder is off.
  goalReminder(S, T) {
    const r = S.settings.reminders?.goals; if (!r || r.on) return null;
    const g = Object.values(S.goals || {}).find(g => g.date && g.date > T && +g.target > goalBalance(g) && diffDays(T, g.date) <= 180); if (!g) return null;
    return { rule: 'goalReminder', title: 'Turn on the savings goal reminder',
      saw: `"${g.name}" has a date in ${diffDays(T, g.date)} days, and its reminder is off.`,
      change: `Savings goal reminder on, at ${r.at || '10:00'}.`, ops: [{ kind: 'setting', path: ['reminders', 'goals', 'on'], from: false, to: true }] };
  },
};

export function proposals(S, T, now) {
  const a = ad(S), out = [];
  for (const [k, f] of Object.entries(RULES)) {
    const d = a.declined[k]; if (d && now - d < QUIET_DAYS * 864e5) continue;
    const p = f(S, T); if (p) out.push({ ...p, id: `${k}-${T}` });
  }
  return out;
}

const getAt = (o, path) => path.reduce((x, k) => x?.[k], o);
function setAt(o, path, v) { let x = o; for (const k of path.slice(0, -1)) x = x[k] ||= {}; x[path.at(-1)] = v; }

// Apply only what the proposal showed. Each op is checked against the record as it is now, and
// skipped if it has changed since (you changed it yourself). Returns the log entry.
export function apply(S, p, { now, T }) {
  const a = ad(S), done = [];
  for (const op of p.ops) {
    if (op.kind === 'setting') { if (getAt(S.settings, op.path) !== op.from) continue; setAt(S.settings, op.path, op.to); done.push(op); }
    else if (op.kind === 'taskDay') { const t = S.tasks?.[op.id]; if (!t || t.done || t.date !== op.from) continue; t.date = op.to; t.updated = now; done.push(op); }
  }
  const e = { id: `a-${now}-${p.rule}-${a.log.length}`, rule: p.rule, title: p.title, at: now, day: T, ops: done, skipped: p.ops.length - done.length, undone: null };
  a.log.unshift(e); a.log = a.log.slice(0, 100);
  return e;
}

// Undo puts back each value that is still what the change set. Anything you changed since stays.
export function undo(S, id, { now }) {
  const e = ad(S).log.find(x => x.id === id); if (!e || e.undone) return null;
  let back = 0, kept = 0;
  for (const op of e.ops) {
    if (op.kind === 'setting') { if (getAt(S.settings, op.path) === op.to) { setAt(S.settings, op.path, op.from); back++; } else kept++; }
    else if (op.kind === 'taskDay') { const t = S.tasks?.[op.id]; if (t && !t.done && t.date === op.to) { t.date = op.from; t.updated = now; back++; } else kept++; }
  }
  e.undone = now; return { back, kept };
}

export function decline(S, rule, now) { ad(S).declined[rule] = now; }
export const history = S => ad(S).log;
