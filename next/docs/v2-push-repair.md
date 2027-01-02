# Notifications that repair themselves (Jan 2, evening)

**What happened:** at 6:30 PM Cairo the push service answered "gone" for the phone's subscription. The reminder
service removed it (as designed), but the reminder it was sending stayed marked as sent, and the phone's Reminders
sheet still said "On", because it only looked at the browser's copy. No reminder could reach the phone after that.

## In the app (test branch claude/push-repair)
- **Checked on every open**, when the app comes back into view (at most every 30 minutes) and when the browser renews
  the subscription (`pushsubscriptionchange` in sw.js tells the open page).
- **Renewed automatically only where permission already exists** and this device had turned notifications on. It
  never asks for permission, never sends a test, and tries at most once every 10 minutes.
- **Respects your choices:** "Turn off here" or "Not on this device" keeps it off; a blocked or reset permission is
  only reported, never re-asked.
- **No duplicates:** one row per device. When a device's subscription is renewed, its older row is removed.
- **Warning:** "Notifications are off on this device" at the top of every screen, with Turn on and Not on this device.
  A failed reconnect shows its reason there and in Reminders.
- **Status in You > Reminders:** connection state, last notification delivered here, the last failure, and the last
  automatic reconnect or failed one.

## On the server (needs your yes, not live)
- **Database:** three empty columns on `l27_push_subs` (`last_ok_at`, `last_fail_at`, `last_fail`).
  Files: `next/db/push-status/` (snapshot, change, check, undo). Tested on a stand-in database: rows and access rules
  unchanged, running it twice is safe, and the undo restores the snapshot exactly.
- **l27-push:** records each device's last delivery and failure (a status number only), and frees a reminder's claim
  when no device took it, so a later run in the 15-minute window sends it once a device is back. What is due, and
  when, is unchanged. Checks: `test/app/push-claim-release.test.mjs`. Undo: deploy `push-v4-next/rollback-live-v3.ts`
  (the function live now), then, if wanted, `3-rollback.sql`.
- Order: database change first (after a verified backup), then the function, then a 15-minute watch.
