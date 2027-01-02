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

## Phone receipts (branch claude/push-receipt, approved Jan 2, 8:26 PM)
Three states, kept apart in You > Reminders:
- **Accepted:** the push service (Google's for Chrome) took the reminder. It does not mean the phone got it.
- **Shown:** the phone's browser displayed it and reported back. It does not mean you saw or read it.
- **Opened:** you tapped it. It still doesn't tell whether you read it, and the app never says you did.

How a receipt is checked:
- Each notification to each device carries its own one-time id (128 random bits), bound to that device's row.
- The id is refused after 24 hours, after a newer notification to that device, and for a step already counted
  (shown once, opened once; no going back). A wrong, old or repeated id changes nothing, and every answer is the same.
- Only the step, the device's subscription address and the id are sent, only to the reminder service's own address.
- Kept per device: the id with its time and state, and the last shown and opened times. No reminder text.
- Ids older than 24 hours are cleared once a day inside the existing 5-minute job (no new scheduled job).
- Receipts never touch the sent-reminder log, so a lost or failed receipt can never cause a second send.

Files: database `next/db/push-receipt/` (five empty columns; snapshot includes scheduled jobs), function
`push-receipt/index.ts`, undo `push-receipt/rollback-live-v4.ts`, then `3-rollback.sql`.
