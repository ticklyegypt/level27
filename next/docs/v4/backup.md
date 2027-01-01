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
