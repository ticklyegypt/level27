# V2 rollout — account beta
The authenticated entry is live.html. It uses the same Supabase project and existing account session, or email/password sign-in, and reads the existing records in place. It never imports demo data. Demo index.html retains a connect-src none CSP. Never delete/replace the root app or enable Part B before real-account tests pass.

## Changes
- Phase 7 career exploration, learning, timeline and reports.
- Phase 8 local, data-backed insights, including comparable calendar-day spending periods, check-in counts and career steps; no external AI service.
- Phase 9 authenticated app entry, account-isolated local storage, install manifest, static offline cache and push handler. The existing server reminder engine remains unchanged. Account reminder settings are intentionally read-only until the upgraded scheduler is tested.
- Phase 10: original settings row ID preserved, legacy goals and balance reports handled, restore time checks and stricter conflict handling. Backups remain in Supabase and export can be downloaded.

## Not yet verified / deferred
- Real account sign-in and PIN gate, cross-device tests, phone screen lock, offline recovery and real push delivery; local browser binary and fake-indexeddb dependency were unavailable. Hosted demo career checklist was tested in the cloud browser: save, reload, and undo passed; hosted account sign-in page loaded. Real account sign-in itself still needs verification.
- Part B and rollback, password/session rotation, one-time device linking, external encrypted automatic backup. Do not run Part B until the account app is tested in two browsers and user has an independent backup.
- Current account Body is manual activity/recovery logging, not an adult progressive exercise prescription. The old device-data fields remain preserved. Nicotine device tracking is not exposed in V2.
- No production records were copied into GitHub or the demo. Account access is restricted by existing Supabase RLS.

## Part B
With the owner's explicit approval, the safe-write migration was applied following a fresh verified backup. Catalog checks confirmed direct insert/update/delete/truncate permissions removed, authenticated reads and RPC access retained, anonymous RPC blocked, account deletion restricted, RLS enabled and scheduled jobs active. The backup matched the database before and after. The live-client write after Part B is the final smoke test. The rollback script restores legacy writes without deleting records; account deletion protection intentionally remains. Device linking and session rotation remain separate from this migration.

## Default address
After Part B, an authenticated task revision reached Supabase through the safe-write RPC. The original root now redirects to the V2 account entry; the demo remains at /next/#demo. The pre-cutover root is recoverable from Git history. Old password links and legacy setup payloads are deliberately not forwarded. Supabase email callbacks are passed to the same-origin V2 auth client; email delivery is not independently verified. Real-device cross-device saves were confirmed by the owner. Offline recovery, simultaneous editing, expanded reminder scheduling, secure device linking and session rotation remain open; no claim of completed Phase 10 is made.
