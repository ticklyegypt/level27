# V2 launch blockers

V2 does not replace the live app until every item below is done and approved.

1. Real-device testing of V2 offline synchronization, simultaneous edits and conflict resolution.
2. Activation of Part B and database-enforced protection against old application versions.
3. Secure device linking, password rotation and obsolete session revocation.
4. Protection against permanent data loss when an account is deleted.
5. Verification of the complete migration and rollback procedure.

Also required for restore: preview and pick single damaged records, never overwrite newer changes automatically, and make a fresh backup before any restore. Done in the Phase 4 preview and in db/live/restore-*.sql; still to be checked on real devices.

Deferred: automatic Google Drive backup, while independent encrypted backups stay available.

Status on Jan 1, 2027 (after the Phase 5 final refinements): all five open. Phase 5 made no database change. Body workouts and templates sync as ordinary V2 records, so blocker 1 now also covers syncing workouts between two real phones.
