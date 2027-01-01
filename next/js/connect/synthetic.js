// Synthetic connectors for the V4 prototype. Made-up data only; they never reach the network. They behave like the
// real services they stand in for in the ways that matter for sync: incremental change lists, recurring and all-day
// events, cancellations, permissions that can be refused or taken back.
const TZ = 'Africa/Cairo';
/** Local Cairo date and time of an instant (Egypt's summer time is handled by the browser's time-zone data). */
export function cairo(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const addDaysISO = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Expand one calendar event into occurrences between two dates (Cairo days). Handles all-day, timed and weekly repeats. */
export function occurrences(ev, from, to) {
  if (ev.status === 'cancelled') return [];
  const allDay = !!ev.start.date, first = allDay ? { date: ev.start.date, time: null } : cairo(ev.start.dateTime);
  const endT = allDay ? null : cairo(ev.end.dateTime).time;
  const rule = (ev.recurrence || []).find(r => r.startsWith('RRULE:'));
  const m = rule && Object.fromEntries(rule.slice(6).split(';').map(x => x.split('=')));
  const count = m?.COUNT ? +m.COUNT : m ? 200 : 1, until = m?.UNTIL ? `${m.UNTIL.slice(0, 4)}-${m.UNTIL.slice(4, 6)}-${m.UNTIL.slice(6, 8)}` : '9999-12-31';
  const step = !m ? 0 : m.FREQ === 'DAILY' ? 1 : m.FREQ === 'WEEKLY' ? 7 * (+m.INTERVAL || 1) : null;
  if (m && step == null) return [{ id: ev.id, title: ev.summary, date: first.date, time: first.time, end: endT, allDay, unsupported: true }];
  const skip = new Set(ev.exdates || []), out = [];
  for (let i = 0, d = first.date; i < count && d <= until && d <= to; i++, d = addDaysISO(d, step || 1e6)) {
    if (d >= from && !skip.has(d)) out.push({ id: ev.id + (m ? '@' + d : ''), title: ev.summary, date: d, time: first.time, end: endT, allDay });
    if (!step) break;
  }
  return out;
}

/** A stand-in for a read-only calendar (Google Calendar shape). `server` is its data, so tests can change it between syncs. */
export function syntheticCalendar(server = sampleCalendarServer()) {
  return { id: 'calendar', name: 'Calendar (synthetic)', kind: 'calendar', readOnly: true, scopes: ['calendar.events.readonly'], server,
    async authorize(ctx, grant = { ok: true }) { return grant.ok ? { ok: true, scopes: ['calendar.events.readonly'] } : { ok: false, why: 'You didn\u2019t give access.' }; },
    async readChanges(ctx, cursor) {
      if (server.revoked) throw Object.assign(new Error('Access was taken back.'), { code: 'revoked' });
      if (server.failNext) { server.failNext--; throw Object.assign(new Error('Calendar service busy'), { retryable: true }); }
      const since = cursor ?? -1, changes = server.log.filter(x => x.v > since).map(x => ({ externalId: x.id, kind: 'event', data: server.events[x.id], deleted: server.events[x.id]?.status === 'cancelled' }));
      const seen = new Map(); for (const c of changes) seen.set(c.externalId, c); // only the latest change per event
      return { changes: [...seen.values()], cursor: server.v };
    },
    async disconnect() {} };
}
export function sampleCalendarServer() {
  const s = { v: 0, events: {}, log: [], revoked: false, failNext: 0 };
  s.put = ev => { s.v++; s.events[ev.id] = ev; s.log.push({ id: ev.id, v: s.v }); };
  s.put({ id: 'e1', summary: 'Team meeting', start: { dateTime: '2027-01-18T09:00:00Z' }, end: { dateTime: '2027-01-18T10:00:00Z' }, recurrence: ['RRULE:FREQ=WEEKLY;COUNT=4'] });
  s.put({ id: 'e2', summary: 'Public holiday', start: { date: '2027-01-25' }, end: { date: '2027-01-26' } });
  s.put({ id: 'e3', summary: 'Dentist', start: { dateTime: '2027-01-21T14:30:00Z' }, end: { dateTime: '2027-01-21T15:00:00Z' } });
  s.put({ id: 'e4', summary: 'Cancelled lunch', start: { dateTime: '2027-01-19T10:00:00Z' }, end: { dateTime: '2027-01-19T11:00:00Z' }, status: 'cancelled' });
  return s;
}

/**
 * A stand-in for Android Health Connect with the three permission states the spec asks to test: denied, granted,
 * revoked. It only shows how the app would react; the real thing needs a native Android app (see docs/v4/android.md).
 */
export function syntheticHealthConnect(device = { permission: 'ask', days: {} }) {
  return { id: 'health', name: 'Health Connect (synthetic)', kind: 'health', readOnly: true, scopes: ['READ_STEPS', 'READ_SLEEP'], device,
    async authorize(ctx, grant = {}) { device.permission = grant.ok ? 'granted' : 'denied'; return grant.ok ? { ok: true, scopes: ['READ_STEPS', 'READ_SLEEP'] } : { ok: false, why: 'Permission denied on the phone. Manual entry still works.' }; },
    async readChanges(ctx, cursor) {
      if (device.permission === 'revoked') throw Object.assign(new Error('Permission was removed in Health Connect.'), { code: 'revoked' });
      if (device.permission !== 'granted') throw new Error('No permission.');
      return { changes: Object.entries(device.days).filter(([d]) => !cursor || d > cursor).map(([d, v]) => ({ externalId: d, kind: 'daily', data: v })), cursor: Object.keys(device.days).sort().at(-1) || cursor };
    },
    async disconnect() { device.permission = 'ask'; } };
}
