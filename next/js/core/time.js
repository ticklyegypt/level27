// Time helpers. Everything in Level 27 runs on Cairo time, whatever the device clock says.
export const TZ = 'Africa/Cairo';
const pad = n => String(n).padStart(2, '0');

/** Parts of a moment in Cairo time: date (YYYY-MM-DD), minutes since midnight, weekday (0 = Sunday). */
// Test clock: the preview's interaction tests pin the day, so results don't depend on the weekday or the hour they
// run at. Only the demo reads it (the account page loads config.js, which sets L27_CONFIG), and only from this tab.
const CLOCK_KEY = 'l27-test-clock';
const pinnedNow = () => { try { if (globalThis.L27_CONFIG) return null; const v = globalThis.sessionStorage?.getItem(CLOCK_KEY); return v ? +v : null; } catch { return null; } };
export function pinClock(ms) { try { if (globalThis.L27_CONFIG) return; if (ms == null) globalThis.sessionStorage?.removeItem(CLOCK_KEY); else globalThis.sessionStorage?.setItem(CLOCK_KEY, String(ms)); } catch {} }
export function cairoNow(d = (p => p == null ? new Date() : new Date(p))(pinnedNow())) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, mins: (+p.hour % 24) * 60 + +p.minute, dow: dow(date) };
}
export const today = () => cairoNow().date;
export const minsNow = () => cairoNow().mins;

/** Date-only arithmetic on YYYY-MM-DD strings, done in UTC so no time zone or daylight change can shift a day. */
const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const addDays = (s, n) => fromUTC(toUTC(s) + n * 864e5);
export const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export const dow = s => new Date(toUTC(s)).getUTCDay();
export const monthKey = s => s.slice(0, 7);
export const nextMonth = mk => { const [y, m] = mk.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };
export const prevMonth = mk => { const [y, m] = mk.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`; };
export const daysInMonth = mk => { const [y, m] = mk.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export const range = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
export const lastN = (n, end = today()) => range(addDays(end, -(n - 1)), n);

export function isoWeek(s) {
  const t = new Date(toUTC(s)); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${pad(Math.ceil(((t - y) / 864e5 + 1) / 7))}`;
}

export const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DOW3 = DOW.map(d => d.slice(0, 3));
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const niceDate = s => `${DOW[dow(s)]}, ${MON[+s.slice(5, 7) - 1]} ${+s.slice(8)}`;
export const shortDate = s => `${MON[+s.slice(5, 7) - 1]} ${+s.slice(8)}`;
export const monthName = mk => `${MONTH[+mk.slice(5) - 1]} ${mk.slice(0, 4)}`;
export const hm = m => { let h = Math.floor(m / 60) % 24; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${pad(m % 60)} ${ap}`; };
