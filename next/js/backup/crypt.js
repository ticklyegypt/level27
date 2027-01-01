// Encrypted Level 27 backups. Everything happens in this browser with its built-in Web Crypto: nothing is sent anywhere.
// Each file gets its own random AES-256-GCM key; that key is locked with your RSA-OAEP 4096 public key, so only your
// private key can open the file. The server (later, for the nightly copy) only ever needs the public key.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const sha256hex = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
export const FORMAT = 'level27-encrypted-backup';

export async function keyId(publicJwk) { return (await sha256hex(enc.encode(publicJwk.n))).slice(0, 16); }

/** A new key pair. The private key is what opens your backups: keep it in your password manager and one more place. */
export async function makeKeys() {
  const kp = await crypto.subtle.generateKey({ ...RSA, modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const pub = await crypto.subtle.exportKey('jwk', kp.publicKey), priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const id = await keyId(pub);
  return {
    id,
    publicFile: { app: 'Level 27', kind: 'backup public key', key_id: id, made: new Date().toISOString(), jwk: pub },
    privateFile: { app: 'Level 27', kind: 'backup PRIVATE key: this opens your backups, never share it', key_id: id, made: new Date().toISOString(), jwk: priv },
  };
}

export async function encryptBackup(text, publicFile) {
  const bytes = enc.encode(text);
  const pub = await crypto.subtle.importKey('jwk', publicFile.jwk, RSA, false, ['encrypt']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, bytes);
  const wrapped = await crypto.subtle.encrypt(RSA, pub, await crypto.subtle.exportKey('raw', aes));
  return {
    format: FORMAT, v: 1, alg: 'AES-256-GCM, key locked with RSA-OAEP-4096-SHA-256', key_id: publicFile.key_id,
    made: new Date().toISOString(), plain_bytes: bytes.length, plain_sha256: await sha256hex(bytes),
    wrapped_key: b64(wrapped), iv: b64(iv), data: b64(data),
  };
}

/** Opens an encrypted backup. Throws if the key doesn't fit or the file was changed in any way. */
export async function decryptBackup(file, privateFile) {
  if (file?.format !== FORMAT) throw new Error("This isn't an encrypted Level 27 backup.");
  if (privateFile?.key_id && file.key_id !== privateFile.key_id) throw new Error('This backup was locked with a different key.');
  const priv = await crypto.subtle.importKey('jwk', privateFile.jwk, RSA, false, ['decrypt']);
  let raw, bytes;
  try { raw = await crypto.subtle.decrypt(RSA, priv, unb64(file.wrapped_key)); } catch { throw new Error('This key does not open this backup.'); }
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) }, aes, unb64(file.data))); }
  catch { throw new Error('The backup was changed or damaged after it was locked, so it was not opened.'); }
  const sha = await sha256hex(bytes);
  if (sha !== file.plain_sha256) throw new Error('The opened backup does not match its checksum.');
  return { text: dec.decode(bytes), sha256: sha, bytes: bytes.length };
}

/** What's inside a Level 27 backup file, for showing before anyone uses it. */
export function summarize(text) {
  const o = JSON.parse(text);
  const docs = Array.isArray(o.l27_docs) ? o.l27_docs : null;
  if (!docs) return { kind: 'unknown' };
  const by = {}; for (const d of docs) by[d.col] = (by[d.col] || 0) + 1;
  return { kind: 'database export', made_at: o.made_at, records: docs.length, by, with_checksums: docs.every(d => /^[0-9a-f]{64}$/.test(d.sha256 || '')) };
}
