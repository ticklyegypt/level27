# Encrypted backup to Drive or Cloudflare (design, not built)

Works today: **You → Backup** makes an encrypted export you save yourself (tested: 9 of 9 format checks, record-by-record comparison, wrong files refused).

## Proposed automatic copies
1. The app builds the same encrypted export on the device. The key is derived from a passphrase you choose and is never uploaded or stored with the file.
2. It uploads the file with its SHA-256 checksum in the name and metadata:
   - **Google Drive:** scope `drive.file` (Google lists it as non-sensitive; the app can only see files it created). `drive` (full access) is restricted and not needed.
   - **Cloudflare R2:** through your own Worker, which holds the bucket binding; no key in the page.
3. After upload it downloads the file again, checks the checksum and decrypts a test record. Only then is the backup marked good.
4. History: keep the last 7 daily, 4 weekly and 12 monthly copies; older ones are removed only after a newer good copy is checked.
5. Restore uses the existing selective restore: nothing ticked by default, newer records never replaced unless ticked, a fresh backup first.
6. Schedule: optional, off by default; daily when the app is open and online (a browser can't run it in the background on its own).

## Recovery if the passphrase is lost
There is none by design: the file can't be opened without it. Keep it in a password manager. The server-side nightly backup (Phase 3) remains a second copy.

## Cost
Both fit free allowances (R2: 10 GB-month; Drive: your storage). A year of copies is well under 100 MB.

## Drive upload client (built, not connected) — Jan 1, 2027

`js/backup/drive.js` is written and tested against a fake Drive (`test/app/drive.test.mjs`, 8 of 8). It:

- asks only for `drive.file`, so Level 27 sees the files it made in one folder, "Level 27 backups", and nothing else in your Drive
- uploads only files already locked by `js/backup/crypt.js`; a plain backup is refused before anything is sent
- downloads each upload again and compares its SHA-256; a copy that doesn't match is removed and reported
- refuses to use a backup that was changed in Drive after it was saved
- keeps the newest copy per day for 7 days, per week for 4 weeks, per month for 12 months, and only removes old copies after a new, checked one exists

There is no Drive button in the app yet, on purpose: a button needs your Google Cloud project's OAuth client id (Personal mode, only you as a test user) and the Google sign-in script allowed in the page's security policy. Both are on your checklist. Until then the encrypted file download and USB copy stay the way to keep an outside backup.
