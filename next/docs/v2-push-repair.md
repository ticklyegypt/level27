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
- **Status in You > Reminders:** connection state, the last reminder the push service accepted for this device (sent, not a receipt from the phone), the last failure, and the last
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

## Limits on retries (your requirements, Jan 2, 7:30 PM)
- A reminder is only due within 15 minutes of its time, so a freed reminder is tried at most about 3 times (one per
  5-minute run) and is never sent hours or days late.
- Each run works out what is due from the records as they are then, so a task completed, deleted or archived in the
  meantime is not retried.
- The claim is taken before sending, and a claim already taken is skipped, so two runs at the same time never both send.
- Stored per device: two times and a status number. No reminder text.
- "Accepted by the push service" means Google (or another browser's service) took it; it is not a receipt from the
  phone. A receipt would need the phone to report back, which is a separate change.
- Pending, not passed: a real automatic repair on the phone.

## Shown on this device (branch claude/push-receipt, needs your yes)
- Each send carries a new one-time id for that device. After the phone shows the notification, its service worker
  sends back only that id and its own subscription address, to the reminder service's own address (checked in sw.js).
- The reminder service saves only the time (`last_seen_at`), on that device's row, and only when the id matches the
  last one sent to it. A wrong or old id changes nothing, and the answer is the same either way.
- Reminders then shows both: "accepted by the push service" and "shown on this device (the device reported it)".
  "Shown" means the browser on the device displayed it; it can't tell whether you looked at it.
- Database: two empty columns (`last_rid`, `last_seen_at`), files `next/db/push-receipt/`, tested on a stand-in
  (rows and rules unchanged, undo exact). Function: `push-receipt/index.ts`; undo `push-receipt/rollback-live-v4.ts`.
