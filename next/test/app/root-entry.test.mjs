import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../../../v2-entry.js',import.meta.url),'utf8');
function redirect(hash=''){let result; const location={href:'https://example.test/'+hash,hash,replace:x=>result=x}; vm.runInNewContext(code,{location,URL,URLSearchParams});return result;}
test('normal shortcut opens authenticated V2',()=>assert.equal(redirect(),'https://example.test/next/live.html'));
test('demo stays isolated',()=>assert.equal(redirect('#demo'),'https://example.test/next/#demo'));
test('legacy password and setup links are not forwarded',()=>{assert.equal(redirect('#link=fictional'),'https://example.test/next/live.html');assert.equal(redirect('#setup=fictional'),'https://example.test/next/live.html');});
test('same-origin auth callback lands on V2',()=>assert.equal(redirect('#access_token=mock&refresh_token=mock2'),'https://example.test/next/live.html#access_token=mock&refresh_token=mock2'));
