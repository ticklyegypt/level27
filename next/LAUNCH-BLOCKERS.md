# V2 launch blockers

V2 does not replace the live app until every item below is done and approved.

1. Real-device testing of V2 offline synchronization, simultaneous edits and conflict resolution.
2. Activation of Part B and database-enforced protection against old application versions.
3. Secure device linking, password rotation and obsolete session revocation.
4. Protection against permanent data loss when an account is deleted.
5. Verification of the complete migration and rollback procedure.

Also required for restore: preview and pick single damaged records, never overwrite newer changes automatically, and make a fresh backup before any restore. Done in the Phase 4 preview and in db/live/restore-*.sql; still to be checked on real devices.

Deferred: automatic Google Drive backup, while independent encrypted backups stay available.

Status on Jan 1, 2027 (after Phase 6): all five open. Phases 5 and 6 made no database change. Workouts, templates and money records sync as ordinary V2 records, so blocker 1 also covers syncing them between two real phones.

## Mandatory Phase 10 checks (set on Jan 1, 2027, with the Phase 5 approval)

1. Real-phone screen lock and workout timer recovery.
2. Restoring an interrupted workout.
3. The same workout edited on two devices at once.
4. Offline workout sync.
5. No duplicate XP.
6. Medical safeguards and age-appropriate guidance.

## Future versions, not in V2

- Mi Fitness imports.
- Health Connect.
- Direct wearable sync.
- AI coaching.

## Phase 7 review branch (not merged)
Original five open blockers unchanged. Before approval, run full browser interactions, all 28 route layout checks and full IndexedDB suite in a supported environment. Added career prep record/backup/restore and concurrent edits of career entries, plus real redacted CSV and concurrent Money edits to Phase 10 testing. No production data touched.
