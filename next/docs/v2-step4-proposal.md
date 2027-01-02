# V2 release, step 4: put V2 live on level27.ticklyegypt.com (for your yes)

Steps 1 and 2 are live and watched. The 15-second timeout for the reminder job was applied at 3:10 PM Cairo and held for
the 15:10, 15:15, 15:20 and 15:25 runs: all answered 200, none timed out, nothing was sent twice, and records, accounts,
access rules, jobs and devices were unchanged. Step 4 is the last step: merging `claude/v2-release` into `main`.

## What changes on the live site
GitHub Pages publishes `main` to level27.ticklyegypt.com. The merge changes the app's code only. No database change, no
server function change, no change to the domain or DNS.
- Reminders become editable: You → Settings → Reminders lets you turn each reminder on or off and set its time, turn
  notifications on or off for this device, send a test, and see today's list ("Today's reminders" sends nothing).
  This is the `pushV2: true` line in `config.js`; the reminder service already reads these settings since step 2.
- The account page loads the Supabase library from the app itself (`next/vendor/supabase/supabase.js`, version 2.119.2,
  unchanged from npm, sha384 03deeedd…a6d9) instead of from cdn.jsdelivr.net, and its security policy no longer allows
  scripts from any other site.
- Sync and timing fixes in `next/js/core` (store, time, push, account) that the stabilization tests cover.
- Device linking code ships but stays hidden: `linkV2` is not set, so no "Add a device" appears and the app never calls
  the linking service. Turning it on is its own step after the real-device security tests.
- The pod log screen stays out, as you decided on Jan 1: nothing on Today or elsewhere shows or edits it. Its readings
  stay in each day's record, which syncs whole, and no code removes them (checked by the stabilization tests).
- Not included: wallets, V3 to V8. They stay on their branches.
- In numbers: 52 files, of which 17 are served to the app (the rest are tests, notes and the SQL kept for the record).
  `main` has not moved since 16a810e, so the merge has no conflicts.

## Checks before the merge
1. All 14 app test suites pass on `claude/v2-release` (checked Jan 2, 3:35 PM Cairo). The real-browser interaction tests
   and the 28-screen check passed on its preview.
2. A fresh server backup, and a read of the snapshot: records 16, accounts 1, access rules 14, 3 jobs on, devices 1,
   each with its fingerprint. Your own backup from Settings is already saved from earlier today; a new one is welcome.
3. Merge with a merge commit (not a fast-forward), so one revert undoes all of it.

## After the merge
- Within a few minutes GitHub Pages serves the new version. Open the app once and it updates itself; if it still shows
  the old screens, close it fully and open it again.
- Read the snapshot again: it must match the one before (nothing in the database moves at this step).
- Watch the next two 5-minute reminder runs: 200 and nothing sent twice.

## What to test on your phone (Samsung A16) and on your PC
1. Open Level 27 and sign in as usual. Today, Money, your countdown and your records look as before.
2. You → Settings → Reminders: the times and switches can be changed. Change one time, tap save, close and reopen: it
   kept the new time.
3. On the phone: "Turn on here" (if not on already), then "Send a test". The test notification arrives.
4. "Today's reminders" lists today's reminders from your settings. Nothing is sent by opening it.
5. Make one small change on the PC (tick a habit), then open the phone: it shows there too. Undo it the same way.
6. Check that there is no "Add a device" anywhere: linking is still off.
Tell me about anything that looks wrong; the undo below takes a minute.

## How to roll back
- Revert the merge commit on `main`. GitHub Pages serves the old app within a few minutes, and devices take it the next
  time they open the app.
- No data moves either way. The reminder service stays on its step-2 version, which was tested with the old app too
  (it keeps to the old reminder times while the settings are not edited). Devices that turned notifications on stay on.
- If you also want the reminder service back to the old one, that is the separate step-2 undo (put back the function
  from `main` 16a810e).
