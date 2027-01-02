// V8 switches: each newer part can be switched off (its records stay), and in the account they stay off until the
// release opens that part's gate. Made-up settings only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const F = await import('../../js/core/features.js');
test('demo: every part starts on and can be switched off one by one', () => {
  for (const f of F.FEATURES) { assert.equal(F.featureOn(f.key, { settings: {} }), true); assert.equal(F.featureOn(f.key, { settings: { features: { [f.key]: false } } }), false); }
  assert.equal(F.screenOn('sim', { settings: { features: { whatIf: false } } }), false); assert.equal(F.screenOn('intel', { settings: { features: { whatIf: false } } }), true);
});
test('account: off by default, and a saved "on" does nothing while the gate is closed', () => {
  for (const f of F.FEATURES) {
    assert.equal(F.featureOn(f.key, { settings: {}, account: true, cfg: {} }), false);
    assert.equal(F.featureOn(f.key, { settings: { features: { [f.key]: true } }, account: true, cfg: {} }), false);
    assert.equal(F.featureOn(f.key, { settings: { features: { [f.key]: true } }, account: true, cfg: { features: { [f.key]: true } } }), true);
    assert.equal(F.featureOn(f.key, { settings: {}, account: true, cfg: { features: { [f.key]: true } } }), false, 'an open gate still waits for your own switch');
  }
});
test('screens that belong to no part are always shown', () => { for (const s of ['today', 'plan', 'body', 'money', 'you']) assert.equal(F.screenOn(s, { settings: { features: { ask: false } }, account: true, cfg: {} }), true); });
test('the live release config opens no gate', () => {
  const cfg = readFileSync(new URL('../../../config.js', import.meta.url), 'utf8').match(/features\s*:/);
  assert.equal(cfg, null, 'config.js names no feature gate');
});
test('every part has a screen in the app and an entry that follows its switch', () => {
  const main = readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8'), you = readFileSync(new URL('../../js/screens/you.js', import.meta.url), 'utf8');
  for (const f of F.FEATURES) assert.match(main, new RegExp(`\\b${f.screen}\\b`));
  assert.match(main, /screenOn\(name, featureCtx\(\)\)/);
  for (const k of ['ask', 'connections', 'agent', 'whatIf', 'adapt']) assert.match(you, new RegExp(`!on\\('${k}'\\)`));
  assert.doesNotMatch(main, /\['system', 'intel', 'connect', 'agent', 'sim', 'adapt'\]\.includes\(name\) && accountMode\(\)/);
});
