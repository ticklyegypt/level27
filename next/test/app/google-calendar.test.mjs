// Google Calendar gateway core and connector, with Google's answers faked (made-up events). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../../calendar/index.ts', import.meta.url), 'utf8');
const core = new Function(src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end')) + '; return { readChanges, fromGoogle, authUrl, seal, unseal, SCOPE };')();
const { googleCalendarConnector } = await import('../../js/connect/google-calendar.js');
const { createHub } = await import('../../js/connect/core.js');
const { occurrences } = await import('../../js/connect/synthetic.js');
const ev = (id, o = {}) => ({ id, status: 'confirmed', summary: 'Meeting ' + id, start: { dateTime: '2027-01-18T09:00:00+02:00' }, end: { dateTime: '2027-01-18T10:00:00+02:00' }, description: 'private notes', attendees: [{ email: 'x@example.test' }], hangoutLink: 'https://meet.example', updated: '2027-01-01T00:00:00Z', ...o });
function google(pages) { const calls = []; return { calls, getPage: async p => { calls.push(p); const f = pages.shift(); if (typeof f === 'function') return f(p); return f; } }; }

test('the consent page asks for read-only calendar access only, offline, with a one-time state', () => {
  const u = new URL(core.authUrl({ clientId: 'cid', redirectUri: 'https://x.supabase.co/functions/v1/l27-calendar', state: 's1' }));
  assert.equal(u.origin, 'https://accounts.google.com'); assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar.events.readonly');
  assert.equal(u.searchParams.get('access_type'), 'offline'); assert.equal(u.searchParams.get('state'), 's1');
});
test('only what Level 27 needs is kept: no notes, guests or meeting links', () => { const d = core.fromGoogle(ev('e1')); assert.deepEqual(Object.keys(d).sort(), ['end', 'id', 'originalStartTime', 'recurrence', 'recurringEventId', 'start', 'status', 'summary', 'updated'].sort()); assert.ok(!JSON.stringify(d).includes('private notes')); assert.ok(!JSON.stringify(d).includes('x@example.test')); });
test('full sync follows every page and returns the sync token', async () => { const g = google([{ items: [ev('a'), ev('b')], nextPageToken: 'p2' }, { items: [ev('c')], nextSyncToken: 'sync1' }]);
  const r = await core.readChanges(g.getPage, null); assert.equal(r.full, true); assert.equal(r.cursor, 'sync1'); assert.equal(r.changes.length, 3); assert.equal(g.calls[1].pageToken, 'p2'); });
test('incremental sync sends the sync token and marks cancelled events as removed', async () => { const g = google([{ items: [ev('b', { summary: 'Moved' }), ev('c', { status: 'cancelled' })], nextSyncToken: 'sync2' }]);
  const r = await core.readChanges(g.getPage, 'sync1'); assert.equal(g.calls[0].syncToken, 'sync1'); assert.equal(r.full, false); assert.deepEqual(r.changes.map(c => [c.externalId, c.deleted]), [['b', false], ['c', true]]); });
test('an expired sync token (410) starts a full sync again', async () => { const g = google([() => { throw Object.assign(new Error('gone'), { status: 410 }); }, { items: [ev('a')], nextSyncToken: 'fresh' }]);
  const r = await core.readChanges(g.getPage, 'old'); assert.equal(r.full, true); assert.equal(r.cursor, 'fresh'); assert.equal(g.calls[1].syncToken, undefined); });
test('tokens are sealed with AES-GCM: readable only with the key, and never the same twice', async () => { const key = Buffer.alloc(32, 7).toString('base64');
  const a = await core.seal(key, 'refresh-abc'), b = await core.seal(key, 'refresh-abc'); assert.notEqual(a, b); assert.equal(await core.unseal(key, a), 'refresh-abc');
  await assert.rejects(core.unseal(Buffer.alloc(32, 8).toString('base64'), a)); });
test('repeats, all-day and Cairo times from Google\u2019s shapes', () => { const d = core.fromGoogle(ev('w', { recurrence: ['RRULE:FREQ=WEEKLY;COUNT=3', 'EXDATE;TZID=Africa/Cairo:20270125T090000'] }));
  assert.equal(occurrences(d, '2027-01-01', '2027-03-01').length, 3); assert.equal(occurrences(d, '2027-01-01', '2027-03-01')[0].time, '09:00');
  assert.deepEqual(occurrences(core.fromGoogle(ev('h', { start: { date: '2027-01-25' }, end: { date: '2027-01-26' } })), '2027-01-01', '2027-02-01').map(o => [o.date, o.allDay]), [['2027-01-25', true]]); });
// The connector through the hub, with the gateway faked.
function gateway(script) { const calls = []; return { calls, fetchImpl: async (url, o) => { const b = JSON.parse(o.body); calls.push(b); const r = script(b); return { ok: r.status ? r.status < 300 : true, status: r.status || 200, json: async () => r.body ?? r }; } }; }
const sb = { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } };
test('synced twice through the hub: no duplicates', async () => { let n = 0; const g = gateway(b => b.action === 'readChanges' ? (n++ ? { changes: [], cursor: 's2' } : { changes: [{ externalId: 'a', kind: 'event', data: core.fromGoogle(ev('a')) }, { externalId: 'b', kind: 'event', data: core.fromGoogle(ev('b')) }], cursor: 's1', full: true }) : {});
  const c = googleCalendarConnector({ gatewayUrl: 'https://gw', sb, apikey: 'pk', fetchImpl: g.fetchImpl }), h = createHub({}, [c], { flags: { calendar: true } });
  await h.connect('google-calendar', { returned: true }); assert.equal((await h.sync('google-calendar')).added, 2); assert.equal((await h.sync('google-calendar')).added, 0);
  assert.equal(g.calls[1].cursor, 's1'); assert.equal(h.records('google-calendar').length, 2); });
test('connecting goes to Google\u2019s own page and nowhere else', async () => { let went; const c = googleCalendarConnector({ gatewayUrl: 'https://gw', sb, fetchImpl: gateway(() => ({ url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' })).fetchImpl, go: u => { went = u; } });
  const r = await c.authorize({}); assert.equal(r.ok, false); assert.match(went, /^https:\/\/accounts\.google\.com\//);
  const bad = googleCalendarConnector({ gatewayUrl: 'https://gw', sb, fetchImpl: gateway(() => ({ url: 'https://evil.example/' })).fetchImpl, go: () => { throw new Error('went'); } });
  await assert.rejects(bad.authorize({}), /Unexpected/); });
test('access taken back at Google shows as revoked', async () => { const c = googleCalendarConnector({ gatewayUrl: 'https://gw', sb, fetchImpl: gateway(() => ({ status: 401, body: {} })).fetchImpl }), h = createHub({}, [c], { flags: { calendar: true } });
  await h.connect('google-calendar', { returned: true }); await h.sync('google-calendar'); assert.equal(h.status('google-calendar').status, 'revoked'); });
