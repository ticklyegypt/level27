// The account page loads its Supabase library from the app itself, pinned by hash, and from no other site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
const lib = readFileSync(new URL('../../vendor/supabase/supabase.js', import.meta.url));
const live = readFileSync(new URL('../../live.html', import.meta.url), 'utf8');
test('the hosted library matches the hash recorded with it', () => {
  const rec = /sha384 ([0-9a-f]{96})/.exec(readFileSync(new URL('../../vendor/supabase/README.txt', import.meta.url), 'utf8'))[1];
  assert.equal(createHash('sha384').update(lib).digest('hex'), rec);
});
test('it loads and offers createClient', () => {
  const ctx = { console, setTimeout, clearTimeout, URL, URLSearchParams, TextEncoder, TextDecoder, fetch: async () => { throw new Error('no network'); }, Headers, Request, Response, AbortController };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(lib.toString(), ctx);
  assert.equal(typeof ctx.supabase.createClient, 'function');
});
test('the account page uses the hosted copy and allows scripts from its own site only', () => {
  assert.match(live, /<script src="vendor\/supabase\/supabase\.js"><\/script>/);
  assert.match(live, /script-src 'self';/); assert.doesNotMatch(live, /jsdelivr|unpkg|cdnjs/);
});
