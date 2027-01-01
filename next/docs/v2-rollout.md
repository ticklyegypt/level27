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
