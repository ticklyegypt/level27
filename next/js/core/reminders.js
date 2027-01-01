// Task reminders inside the preview. While the preview is open, a task's reminder shows at its time on its due day
// (as a message and a banner on Today). Reminders on a closed app need the push service of the live app; that
// comes when V2 replaces it (the live app's reminders keep working until then).
import { state, update } from './store.js';
import { today, minsNow } from './time.js';
import { toast } from '../ui/sheet.js';
import { isOpen, effDate } from '../calc/plan.js';
const toMins = s => { const [h, m] = (s || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
/** Tasks whose reminder time has come today and that haven't reminded yet. */
export function dueReminders(S, T, mins) { return Object.entries(S.tasks).map(([id, t]) => ({ id, ...t })).filter(t => isOpen(t) && t.reminder && t.date === T && effDate(t, T) === T && toMins(t.reminder) <= mins && t.reminded !== T); }
/** Reminders that went off today and are still open: Today shows them until they're done or put away. */
export const activeReminders = (S, T) => Object.entries(S.tasks).map(([id, t]) => ({ id, ...t })).filter(t => isOpen(t) && t.reminded === T && t.remHidden !== T);
export function startReminders() {
  const check = () => { const T = today(), due = dueReminders(state(), T, minsNow()); if (!due.length) return;
    update(st => { for (const t of due) st.tasks[t.id].reminded = T; }); due.forEach(t => toast(`Reminder: ${t.title}`)); };
  check(); return setInterval(check, 20000);
}
