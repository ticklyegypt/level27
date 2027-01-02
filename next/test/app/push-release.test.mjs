// Pre-deployment checks for the reminder service update (release step 2), asked for on Jan 2.
// Runs the new push/index.ts and the code live today (test/fixtures/push-live-before.ts, saved from the live function)
// side by side, on made-up records, with every 5-minute run of whole days simulated in Cairo time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const load = f => readFileSync(new URL(f, import.meta.url), 'utf8');
// That release is live (test/fixtures/push-live-v2.ts); later changes have their own checks (push-tasks-release, push-claim-release).
const NEW = load('../fixtures/push-live-v2.ts'), OLD = load('../fixtures/push-live-before.ts');
const coreOf = src => src.slice(src.indexOf('// ---- core start'), src.indexOf('// ---- core end'));
const N = new Function(coreOf(NEW) + '; return { dueFor, cairoNow, scheduleFor };')();
const O = new Function(coreOf(OLD) + '; return { dueFor, cairoNow };')();
const docs = (settings, o = {}) => ({ settings, days: {}, ice: {}, months: {}, tasks: {}, ...o });
const OFF = { prayers: false, month: false, ice: false, review: false, check: false };

// Every 5-minute run from one UTC time to another, as pg_cron does. `claimed` is l27_push_sent: a key is sent once.
function runs(core, d, fromUtc, toUtc, claimed = new Set()) {
  const sent = [];
  for (let t = Date.parse(fromUtc); t < Date.parse(toUtc); t += 5 * 60e3) {
    const now = core.cairoNow(new Date(t));
    for (const x of core.dueFor(d, now)) if (!claimed.has(x.key)) { claimed.add(x.key); sent.push({ key: x.key, at: `${now.date} ${String(Math.floor(now.mins / 60)).padStart(2, '0')}:${String(now.mins % 60).padStart(2, '0')}` }); }
  }
  return sent;
}
const keys = xs => xs.map(x => x.key).sort();

test('1. V2 switches and chosen times: each reminder follows its own switch and time', () => {
  const S = { city: 'Cairo', reminders: { ...OFF, check: { on: true, at: '21:30' }, review: { on: true, at: '15:00', day: 5 }, month: { on: true, at: '09:15' }, ice: { on: true, at: '11:00' } } };
  const d = docs(S, { ice: { i1: { name: 'Shoes', status: 'wait', until: '2027-01-01' } } });
  const sent = runs(N, d, '2026-12-31T22:00:00Z', '2027-01-01T22:00:00Z'); // Fri Jan 1, Cairo
  assert.deepEqual(sent.map(x => x.at), ['2027-01-01 09:15', '2027-01-01 11:00', '2027-01-01 15:00', '2027-01-01 21:30']);
  const off = runs(N, docs({ city: 'Cairo', reminders: { ...OFF, check: { on: false, at: '21:30' }, review: { on: false, at: '15:00', day: 5 }, month: { on: false }, ice: { on: false } } }, { ice: d.ice }), '2026-12-31T22:00:00Z', '2027-01-01T22:00:00Z');
  assert.deepEqual(off, [], 'every switch off: nothing at all');
  const live = runs(O, docs({ city: 'Cairo', reminders: { ...OFF, check: { on: false, at: '21:30' } } }), '2026-12-31T22:00:00Z', '2027-01-01T22:00:00Z');
  assert.deepEqual(keys(live), ['check:2027-01-01'], 'the live code sends a check-in switched off in V2: the bug this fixes');
});

test('2. Cairo time: winter, summer, and both daylight-saving change nights of 2027', () => {
  assert.deepEqual(N.cairoNow(new Date('2027-01-15T16:00:00Z')), { date: '2027-01-15', mins: 18 * 60, dow: 5 });
  assert.equal(N.cairoNow(new Date('2027-07-15T15:00:00Z')).mins, 18 * 60, 'summer is UTC+3');
  const S = { city: 'Cairo', reminders: { ...OFF, check: { on: true, at: '18:00' } } };
  for (const [from, to, day] of [['2027-04-29T20:00:00Z', '2027-04-30T22:00:00Z', '2027-04-30'], ['2027-10-28T19:00:00Z', '2027-10-29T23:00:00Z', '2027-10-29']]) {
    const sent = runs(N, docs(S), from, to).filter(x => x.key === `check:${day}`);
    assert.deepEqual(sent.map(x => x.at), [`${day} 18:00`], 'once, at 18:00 local, on a change day');
  }
  const late = { city: 'Cairo', reminders: OFF };
  const d = docs(late, { tasks: { t: { title: 'Late one', date: '2027-10-28', reminder: '23:30' } } });
  assert.equal(runs(N, d, '2027-10-28T18:00:00Z', '2027-10-29T02:00:00Z').length, 1, 'the hour that happens twice in autumn sends it once');
  const spring = docs(late, { tasks: { t: { title: 'Skipped hour', date: '2027-04-30', reminder: '00:30' } } });
  assert.equal(runs(N, spring, '2027-04-29T20:00:00Z', '2027-04-30T04:00:00Z').length, 0, 'a time inside the skipped spring hour never comes (known limit, see report)');
});

test('3 and 7. Task and payment reminders; done and let-go tasks, and settled payments, never remind', () => {
  const S = { city: 'Cairo', reminders: { ...OFF, payments: { on: true, at: '10:00', before: 2 } },
    debts: [{ id: 'p1', name: 'Phone', dueDay: 12 }, { id: 'p2', name: 'Course', dueDay: 12 }, { id: 'p3', name: 'Old loan', dueDay: 12, end: '2026-12' }, { id: 'p4', name: 'Before-paid', dueDay: 12 }] };
  const d = docs(S, { months: { '2027-01': { paid: { p2: 'own', p4: 'before' } } }, tasks: {
    a: { title: 'Call the bank', date: '2027-01-10', reminder: '09:00' }, b: { title: 'Done one', date: '2027-01-10', reminder: '09:00', done: true },
    c: { title: 'Let go', date: '2027-01-10', reminder: '09:00', dropped: true }, e: { title: 'No time', date: '2027-01-10' },
    f: { title: 'Remind earlier', date: '2027-01-20', remindOn: '2027-01-10', reminder: '08:30' } } });
  const sent = runs(N, d, '2027-01-09T22:00:00Z', '2027-01-10T22:00:00Z');
  assert.deepEqual(sent.map(x => `${x.at} ${x.key}`), ['2027-01-10 08:30 task:2027-01-10:f', '2027-01-10 09:00 task:2027-01-10:a', '2027-01-10 10:00 pay:2027-01:p1']);
  assert.deepEqual(runs(N, d, '2027-01-11T22:00:00Z', '2027-01-12T22:00:00Z'), [], 'not again on the due day itself when "2 days before" is chosen');
});

test('4. No duplicates during the switch: old code until 18:02, new code after, sharing the sent log', () => {
  const S = { city: 'Cairo', reminders: { check: true, review: true, prayers: true, month: true, ice: true } }; // V1-style
  const d = docs(S, { ice: { i1: { name: 'Shoes', status: 'wait', until: '2027-02-05' } } });
  const claimed = new Set();
  const before = runs(O, d, '2027-02-04T22:00:00Z', '2027-02-05T16:02:00Z', claimed); // Fri Feb 5, up to 18:02 Cairo
  const after = runs(N, d, '2027-02-05T16:02:00Z', '2027-02-05T22:00:00Z', claimed);
  const all = [...before, ...after].map(x => x.key);
  assert.equal(new Set(all).size, all.length, 'no key twice');
  assert.deepEqual(keys([...before, ...after]), keys(runs(O, d, '2027-02-04T22:00:00Z', '2027-02-05T22:00:00Z')), 'the same reminders as the live code alone would send');
  assert.ok(all.includes('check:2027-02-05') && all.includes('review:2027-02-05'));
});

test('5. V1 settings: a whole week gives exactly the same reminders, keys and times as the live code', () => {
  const S = { city: 'Sherouk City', reminders: { check: true, review: true, prayers: true, month: true, ice: false } };
  const d = docs(S, { days: { '2027-03-03': { checked: true } } });
  const a = runs(O, d, '2027-02-28T22:00:00Z', '2027-03-07T22:00:00Z'), b = runs(N, d, '2027-02-28T22:00:00Z', '2027-03-07T22:00:00Z');
  assert.deepEqual(b.map(x => x.key + '@' + x.at), a.map(x => x.key + '@' + x.at));
  assert.ok(a.length > 30);
});

test('6. Existing device subscriptions stay valid: same sending keys and the same subscription handling', () => {
  const fn = (src, name) => src.slice(src.indexOf(`async function ${name}(`), src.indexOf('\n}\n', src.indexOf(`async function ${name}(`)) + 2);
  for (const name of ['keys', 'deliver']) assert.equal(fn(NEW, name), fn(OLD, name), `${name}() unchanged`);
  for (const name of ['makeVapid', 'vapidAuth', 'encryptPush', 'sendPush']) assert.ok(coreOf(OLD).includes(`function ${name}(`) && coreOf(NEW).includes(coreOf(OLD).slice(coreOf(OLD).indexOf(`function ${name}(`), coreOf(OLD).indexOf('\n}', coreOf(OLD).indexOf(`function ${name}(`)))), `${name} unchanged`);
  assert.equal((NEW.match(/from\('l27_push_subs'\)\.(delete|insert|update|upsert)/g) || []).length, (OLD.match(/from\('l27_push_subs'\)\.(delete|insert|update|upsert)/g) || []).length, 'no new writes to subscriptions');
  assert.match(NEW, /const SUBJECT = 'https:\/\/level27\.ticklyegypt\.com\/';/);
});

test("8. Today's reminders sends nothing and saves nothing", () => {
  const p = NEW.slice(NEW.indexOf('async function preview('), NEW.indexOf('async function test('));
  assert.doesNotMatch(p, /deliver|sendPush|\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
  assert.match(p, /signedIn\(req\)/, 'only for the signed-in account');
  const d = docs({ city: 'Cairo', reminders: { ...OFF, check: { on: true, at: '21:00' } } }), before = JSON.stringify(d);
  assert.equal(N.scheduleFor(d, '2027-01-22', 5).length, 1); assert.equal(JSON.stringify(d), before);
  assert.match(NEW.slice(NEW.indexOf("body.action === 'tick'"), NEW.indexOf("body.action === 'preview'")), /tick\(\)/, 'only the tick action sends on a schedule');
});
