// Task reminders inside the preview. While the preview is open, a task's reminder shows at its time on its due day
// (as a message and a banner on Today). A task with no due day can have a reminder when you pick its day and time. Reminders on a closed app need the push service of the live app; that
// comes when V2 replaces it (the live app's reminders keep working until then).
import { state, update } from './store.js';
import { today, minsNow } from './time.js';
import { toast } from '../ui/sheet.js';
import { isOpen, effDate } from '../calc/plan.js';
const toMins = s => { const [h, m] = (s || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
/** Tasks whose reminder time has come today and that haven't reminded yet. */
/** The day a task's reminder goes off: the reminder day you picked, or else its due day. */
export const remindDay = t => t.remindOn || t.date || null;
export function dueReminders(S, T, mins) { return Object.entries(S.tasks).map(([id, t]) => ({ id, ...t })).filter(t => isOpen(t) && t.reminder && (t.remindOn ? t.remindOn === T : t.date === T && effDate(t, T) === T) && toMins(t.reminder) <= mins && t.reminded !== T); }
/** Reminders that went off today and are still open: Today shows them until they're done or put away. */
export const activeReminders = (S, T) => Object.entries(S.tasks).map(([id, t]) => ({ id, ...t })).filter(t => isOpen(t) && t.reminded === T && t.remHidden !== T);
export function startReminders() {
  const check = () => { const T = today(), due = dueReminders(state(), T, minsNow()); if (!due.length) return;
    update(st => { for (const t of due) st.tasks[t.id].reminded = T; }); due.forEach(t => toast(`Reminder: ${t.title}`)); };
  check(); return setInterval(check, 20000);
}
