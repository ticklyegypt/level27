// Encrypted backups to your own Google Drive (V4). NOT CONNECTED: needs a Google OAuth client id (your step).
// Scope drive.file only: Level 27 can see just the files it made, in a folder it made, nothing else in your Drive.
// The file uploaded is the already-encrypted backup (js/backup/crypt.js); its key never leaves your hands.
// After each upload the file is downloaded again and its checksum compared; only then is it counted as good.
import { sha256hex } from './crypt.js';
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'Level 27 backups';
const enc = new TextEncoder();

/** {getToken() -> access token, fetchImpl}. Every call goes to Google's own Drive API and nowhere else. */
export function driveClient({ getToken, fetchImpl = fetch }) {
  async function call(url, o = {}) {
    const r = await fetchImpl(url, { ...o, headers: { ...(o.headers || {}), Authorization: 'Bearer ' + await getToken() } });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Google Drive access was taken back or not given.'), { code: 'revoked' });
    if (!r.ok) throw Object.assign(new Error('Google Drive answered ' + r.status + '.'), { retryable: r.status >= 500 || r.status === 429 });
    return r;
  }
  async function folder() {
    const q = encodeURIComponent(`name = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
    const found = await (await call(`${API}/files?q=${q}&fields=files(id)&spaces=drive`)).json();
    if (found.files?.length) return found.files[0].id;
    return (await (await call(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
  }
  /** Upload one encrypted backup and check it. Returns {id, name, sha256, verified}. */
  async function upload(encrypted, { at = new Date() } = {}) {
    if (encrypted?.format !== 'level27-encrypted-backup') throw new Error('Only encrypted backups are uploaded.');
    const body = JSON.stringify(encrypted), sha = await sha256hex(enc.encode(body)), parent = await folder();
    const name = `level27-${at.toISOString().slice(0, 10)}-${sha.slice(0, 8)}.l27backup.json`, boundary = 'l27' + sha.slice(0, 16);
    const meta = { name, parents: [parent], mimeType: 'application/json', appProperties: { l27: 'backup', sha256: sha, key_id: String(encrypted.key_id || ''), made: encrypted.made || at.toISOString() } };
    const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    const made = await (await call(`${UP}/files?uploadType=multipart&fields=id,name`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart })).json();
    const back = new Uint8Array(await (await call(`${API}/files/${made.id}?alt=media`)).arrayBuffer());
    const verified = await sha256hex(back) === sha;
    if (!verified) { await call(`${API}/files/${made.id}`, { method: 'DELETE' }).catch(() => {}); throw new Error('The copy in Drive didn\u2019t match what was sent, so it was removed. Try again.'); }
    return { id: made.id, name, sha256: sha, verified };
  }
  /** Backups in the folder, newest first, with the checksum each was saved with. */
  async function list() {
    const parent = await folder(), q = encodeURIComponent(`'${parent}' in parents and trashed = false and appProperties has { key='l27' and value='backup' }`);
    const r = await (await call(`${API}/files?q=${q}&orderBy=createdTime desc&pageSize=200&fields=files(id,name,createdTime,size,appProperties)`)).json();
    return (r.files || []).map(f => ({ id: f.id, name: f.name, at: f.createdTime, size: +f.size || 0, sha256: f.appProperties?.sha256, key_id: f.appProperties?.key_id }));
  }
  /** Download one backup and check it against the checksum it was saved with. */
  async function download(f) {
    const bytes = new Uint8Array(await (await call(`${API}/files/${f.id}?alt=media`)).arrayBuffer());
    if (f.sha256 && await sha256hex(bytes) !== f.sha256) throw new Error('This backup in Drive was changed since it was saved, so it was not used.');
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  /** Remove backups the keep rule doesn't need. Only ever after a newer, checked backup exists. */
  async function prune(files, { now = new Date(), newestVerified }) {
    if (!newestVerified) return [];
    const drop = toPrune(files, now).filter(id => id !== newestVerified);
    for (const id of drop) await call(`${API}/files/${id}`, { method: 'DELETE' });
    return drop;
  }
  return { folder, upload, list, download, prune };
}
/** Keep the newest per day for 7 days, per week for 4 weeks, per month for 12 months. Returns the ids to remove. */
export function toPrune(files, now = new Date()) {
  const keep = new Set(), seen = { d: new Set(), w: new Set(), m: new Set() }, day = 864e5;
  for (const f of [...files].sort((a, b) => b.at.localeCompare(a.at))) {
    const t = Date.parse(f.at), age = (now - t) / day, d = f.at.slice(0, 10), m = f.at.slice(0, 7), w = Math.floor((t / day + 3) / 7);
    if (age < 7 && !seen.d.has(d)) { seen.d.add(d); keep.add(f.id); }
    if (age < 28 && !seen.w.has(w)) { seen.w.add(w); keep.add(f.id); }
    if (age < 366 && !seen.m.has(m)) { seen.m.add(m); keep.add(f.id); }
  }
  if (files.length) keep.add([...files].sort((a, b) => b.at.localeCompare(a.at))[0].id); // the newest always stays
  return files.filter(f => !keep.has(f.id)).map(f => f.id);
}
