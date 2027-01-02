// V2 stabilization checks (Jan 2027 overnight audit). Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const { merge } = await import('../../js/sync/engine.js');
const { toRecords, fromRecords } = await import('../../js/core/records.js');

test('learning added on two devices at once: both entries are kept, no clash', () => {
  const base = { v: [{ id: 'l1', name: 'Course A', progress: 0.2 }] };
  const phone = { v: [...base.v, { id: 'l2', name: 'Book B' }] }, laptop = { v: [...base.v, { id: 'l3', name: 'Course C' }] };
  const m = merge(base, phone, laptop);
  assert.deepEqual(m.data.v.map(x => x.id).sort(), ['l1', 'l2', 'l3']); assert.deepEqual(m.clash, []);
});
test('the same learning entry changed on both devices: the account copy wins and the clash is kept for review', () => {
  const base = { v: [{ id: 'l1', progress: 0.2 }] }, m = merge(base, { v: [{ id: 'l1', progress: 0.5 }] }, { v: [{ id: 'l1', progress: 0.7 }] });
  assert.equal(m.data.v[0].progress, 0.7); assert.deepEqual(m.clash, ['v']);
});
test('timeline, learning and career items travel as their own records and come back unchanged', () => {
  const S = { days: {}, settings: {}, learning: [{ id: 'a' }], careerItems: [{ id: 'b' }], timeline: [{ id: 'c', done: true }] };
  const back = fromRecords([...toRecords(S).values()]);
  assert.deepEqual([back.learning, back.careerItems, back.timeline], [S.learning, S.careerItems, S.timeline]);
});
test('every list that lives in one record gives its items an id, so two devices are combined, not overwritten', () => {
  const src = ['screens/you.js', 'calc/career-prep.js'].map(f => readFileSync(new URL('../../js/' + f, import.meta.url), 'utf8')).join('\n');
  assert.match(src, /timeline\.push\(\{ id: uid\(\)/); assert.match(src, /!value\?\.id\)return false/);
});
test('no pod screen on Today, as you decided on Jan 1; the stored readings are still read by nothing that changes them', () => {
  const src = readFileSync(new URL('../../js/screens/today.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /podCard|data-form=pod/);
  const all = readdirSync(new URL('../../js', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js') && !f.includes('demo') && !f.includes('selftest'));
  for (const f of all) assert.doesNotMatch(readFileSync(new URL('../../js/' + f, import.meta.url), 'utf8'), /delete [a-z.]*\.pod\b|\.pod = (null|undefined)/, f);
});
test('the offline copy lists every script the app loads', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8'), shell = JSON.parse(sw.match(/const SHELL = (\[.*?\]);/)[1]);
  const all = readdirSync(new URL('../../js', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js')).map(f => './js/' + f);
  assert.deepEqual(all.filter(f => !shell.includes(f)), []);
});
test('Today shows the long-day label once', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../js/screens/today.js', import.meta.url), 'utf8');
  assert.ok(!/isLong\(T\) \? pill\(S\.settings\.longLabel/.test(src), 'the day type already says Long day');
});

test('device linking stays hidden until the linkV2 setting is on, and the release config leaves it off', async () => {
  const { readFileSync } = await import('node:fs');
  const acc = readFileSync(new URL('../../js/core/account.js', import.meta.url), 'utf8'), dev = readFileSync(new URL('../../js/flows/devices.js', import.meta.url), 'utf8');
  const cfg = readFileSync(new URL('../../../config.js', import.meta.url), 'utf8');
  assert.match(acc, /linkOn\(\)\?'<button type="button" id="link-login"/);
  assert.match(acc, /if\(!linkOn\(\)\) return login/);
  assert.match(dev, /L27_CONFIG\?\.linkV2 \? `\s*<section class="card flat"><b>Add a device<\/b>/);
  assert.doesNotMatch(cfg, /linkV2\s*:\s*true/);
});
