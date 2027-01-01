import { makeKeys, encryptBackup, decryptBackup, summarize, sha256hex } from '../js/backup/crypt.js';
const $ = id => document.getElementById(id);
const save = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const read = input => { const f = input.files?.[0]; if (!f) throw new Error('Choose the file first.'); return f.text().then(t => ({ name: f.name, text: t })); };
const show = (el, text, tone) => { el.hidden = false; el.textContent = text; el.className = 'out' + (tone ? ' ' + tone : ''); };
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

$('make').onclick = async () => {
  const out = $('makeOut'); show(out, 'Making your key…');
  try {
    const k = await makeKeys();
    save(`level27-backup-PRIVATE-key-${k.id}.json`, JSON.stringify(k.privateFile, null, 1));
    save(`level27-backup-public-key-${k.id}.json`, JSON.stringify(k.publicFile, null, 1));
    show(out, `Your key ${k.id} is made, and 2 files were downloaded.\n\nPut the PRIVATE key file in your password manager and on one more place now. Don't keep it in the same folder as your backups.`, 'ok');
  } catch (e) { show(out, 'The key could not be made: ' + e.message, 'bad'); }
};

$('lock').onclick = async () => {
  const out = $('lockOut');
  try {
    const b = await read($('lockBackup')), k = JSON.parse((await read($('lockKey'))).text);
    if (!k?.jwk || k.jwk.d) throw new Error(k?.jwk?.d ? 'That is the private key. Locking only needs the public key.' : "That isn't a Level 27 public key.");
    const s = summarize(b.text);
    const locked = await encryptBackup(b.text, k);
    save(b.name.replace(/\.json$/i, '') + '.l27enc', JSON.stringify(locked));
    show(out, `Locked with key ${k.key_id}: ${s.records ?? '?'} records, checksum ${locked.plain_sha256.slice(0, 12)}…\nThe locked file was downloaded. You can keep it in Google Drive.`, 'ok');
  } catch (e) { show(out, e.message, 'bad'); }
};

$('open').onclick = async () => {
  const out = $('openOut');
  try {
    const f = JSON.parse((await read($('openFile'))).text), k = JSON.parse((await read($('openKey'))).text);
    const r = await decryptBackup(f, k), s = summarize(r.text);
    const kinds = s.by ? Object.entries(s.by).map(([c, n]) => `${c} ${n}`).join(', ') : '';
    show(out, `Opened and checked. The file is exactly as it was when it was locked (checksum ${r.sha256.slice(0, 12)}…).\n\n${s.records ?? '?'} records: ${kinds}\nExported ${s.made_at ?? 'unknown'}\nEvery record has its own checksum: ${s.with_checksums ? 'yes' : 'no'}\n\nThe opened file was downloaded, so it can be checked against the database or used to restore.`, 'ok');
    save(`level27-backup-opened-${day()}.json`, r.text);
  } catch (e) { show(out, e.message, 'bad'); }
};
