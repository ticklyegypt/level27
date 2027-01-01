// Encrypted Drive backups (js/backup/drive.js) against a fake Drive: no Google account is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
const { driveClient, toPrune, SCOPE } = await import('../../js/backup/drive.js');
const { makeKeys, encryptBackup, decryptBackup } = await import('../../js/backup/crypt.js');

function fakeDrive({ corrupt = false, status = 200 } = {}) {
  const files = new Map(), calls = []; let n = 0;
  const res = (code, body) => ({ ok: code < 300, status: code, json: async () => body, arrayBuffer: async () => new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)).buffer });
  const fetchImpl = async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', auth: o.headers?.Authorization, body: o.body });
    assert.match(url, /^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\//, 'only Google Drive');
    if (status !== 200) return res(status, {});
    const u = new URL(url), id = u.pathname.split('/files/')[1];
    if (o.method === 'DELETE') { files.delete(id); return res(204, {}); }
    if (u.pathname.endsWith('/files') && o.method === 'POST' && !url.includes('upload')) { const f = JSON.parse(o.body); const fid = 'folder' + (++n); files.set(fid, { ...f, id: fid }); return res(200, { id: fid }); }
    if (url.includes('uploadType=multipart')) {
      const parts = o.body.split(/--l27[0-9a-f]+/); const meta = JSON.parse(parts[1].split('\r\n\r\n')[1]); const body = parts[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
      const fid = 'f' + (++n); files.set(fid, { ...meta, id: fid, body: corrupt ? body.replace('"', "'") : body, createdTime: meta.appProperties.made, size: body.length }); return res(200, { id: fid, name: meta.name });
    }
    if (id && u.searchParams.get('alt') === 'media') return res(200, files.get(id).body);
    if (u.pathname.endsWith('/files')) {
      const q = u.searchParams.get('q');
      if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) return res(200, { files: [...files.values()].filter(f => f.mimeType === 'application/vnd.google-apps.folder').map(f => ({ id: f.id })) });
      return res(200, { files: [...files.values()].filter(f => f.appProperties?.l27 === 'backup').sort((a, b) => b.createdTime.localeCompare(a.createdTime)) });
    }
    return res(404, {});
  };
  return { files, calls, fetchImpl };
}
const token = async () => 'fake-token';

test('the scope is drive.file, which sees only files Level 27 made', () => assert.equal(SCOPE, 'https://www.googleapis.com/auth/drive.file'));
test('an encrypted backup uploads, is read back and checked, and opens with the private key', async () => {
  const d = fakeDrive(), c = driveClient({ getToken: token, fetchImpl: d.fetchImpl }), k = await makeKeys();
  const enc = await encryptBackup('{"app":"Level 27","data":{"days":{}}}', k.publicFile);
  const up = await c.upload(enc, { at: new Date('2027-01-02T10:00:00Z') });
  assert.equal(up.verified, true); assert.match(up.name, /^level27-2027-01-02-[0-9a-f]{8}\.l27backup\.json$/);
  assert.ok(d.calls.every(x => x.auth === 'Bearer fake-token'));
  const [f] = await c.list(); assert.equal(f.sha256, up.sha256);
  const back = await c.download(f); assert.equal((await decryptBackup(back, k.privateFile)).text, '{"app":"Level 27","data":{"days":{}}}');
  await c.upload(enc, { at: new Date('2027-01-03T10:00:00Z') });
  assert.equal([...d.files.values()].filter(f => f.mimeType?.includes('folder')).length, 1, 'one folder, reused');
});
test('a plain, unencrypted backup is refused before anything is sent', async () => {
  const d = fakeDrive(), c = driveClient({ getToken: token, fetchImpl: d.fetchImpl });
  await assert.rejects(c.upload({ app: 'Level 27', data: {} }), /Only encrypted/); assert.equal(d.calls.length, 0);
});
test('a copy that comes back different is removed and reported, never counted as good', async () => {
  const d = fakeDrive({ corrupt: true }), c = driveClient({ getToken: token, fetchImpl: d.fetchImpl }), k = await makeKeys();
  await assert.rejects(c.upload(await encryptBackup('x', k.publicFile)), /didn.t match/);
  assert.equal([...d.files.values()].filter(f => f.appProperties?.l27).length, 0);
});
test('a backup changed in Drive after saving is not used', async () => {
  const d = fakeDrive(), c = driveClient({ getToken: token, fetchImpl: d.fetchImpl }), k = await makeKeys();
  await c.upload(await encryptBackup('x', k.publicFile)); const [f] = await c.list();
  d.files.get(f.id).body = d.files.get(f.id).body.replace('AES', 'XYZ');
  await assert.rejects(c.download(f), /changed since/);
});
test('taken-back access reads as revoked; a server error can be retried', async () => {
  const k = await makeKeys(), e = await encryptBackup('x', k.publicFile);
  await assert.rejects(driveClient({ getToken: token, fetchImpl: fakeDrive({ status: 401 }).fetchImpl }).upload(e), err => err.code === 'revoked');
  await assert.rejects(driveClient({ getToken: token, fetchImpl: fakeDrive({ status: 503 }).fetchImpl }).upload(e), err => err.retryable === true);
});
test('keep rule: newest per day for a week, per week for 4 weeks, per month for a year; the newest always stays', () => {
  const now = new Date('2027-06-30T12:00:00Z'), files = [];
  for (let i = 0; i < 400; i++) files.push({ id: 'b' + i, at: new Date(now - i * 864e5).toISOString() });
  files.push({ id: 'dup', at: new Date(now - 36e5).toISOString() });
  const drop = new Set(toPrune(files, now)), kept = files.filter(f => !drop.has(f.id));
  assert.ok(kept.length >= 7 + 3 && kept.length <= 7 + 4 + 12, 'kept ' + kept.length);
  assert.ok(!drop.has('b0'), 'the newest stays'); assert.ok(drop.has('dup'), 'an older copy the same day goes');
  assert.ok(files.filter(f => (now - Date.parse(f.at)) / 864e5 > 366).every(f => drop.has(f.id)), 'older than a year goes');
  assert.deepEqual(toPrune([], now), []);
});
test('prune does nothing until a checked backup exists, and never removes that one', async () => {
  const d = fakeDrive(), c = driveClient({ getToken: token, fetchImpl: d.fetchImpl });
  const files = [{ id: 'a', at: '2027-01-01T01:00:00Z' }, { id: 'b', at: '2027-01-01T02:00:00Z' }];
  assert.deepEqual(await c.prune(files, { now: new Date('2027-01-01T03:00:00Z') }), []);
  assert.deepEqual(await c.prune(files, { now: new Date('2027-01-01T03:00:00Z'), newestVerified: 'b' }), ['a']);
});
