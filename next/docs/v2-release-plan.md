# V2 release plan (prepared Jan 2, 2027, for your approval)

Progress (Jan 2): step 1 done, l27-link deployed at 7:17 AM Cairo, unused by the app. Linking database part
(`db/link/`, found missing from the live Part A) applied at about 2:36 PM Cairo after a checked server backup: 3-check 7 of 7,
and records, accounts, access rules, scheduled jobs, change log and reminder devices unchanged
(`db/link/live-run-2027-01-02.txt`). Linking stays off in the app (linkV2) until the real-device security tests pass.
Step 2 done: `l27-push` version 2 deployed at 14:43:43 Cairo after the 8 pre-deployment checks passed
(`test/fixtures/push-pre-deploy-2027-01-02.txt`); the deployed code reads back identical to `push/index.ts`. 15-minute watch:
14:45 run hit pg_net's 5 s caller timeout during the first cold boot (1.1 s boot, no error, nothing due, covered by the
15-minute window); 14:50 sent 1 (Asr, once); 14:55 sent 0. No error, read failed, claim failed or push refused lines;
duplicates 0; devices 1; snapshot identical to after the link migration. No rollback. Log: level27/push-v2/live-deploy-2027-01-02.txt.

The live app (level27.ticklyegypt.com) already runs V2 from `main` (commit 16a810e, the signed-in V2 that went live on
Jan 1). This release adds the stabilization branch on top. **Nothing below has been done.** Each step waits for your yes,
one at a time, and each has its own check and its own undo.

## What the release changes
| Change | Where | Live effect |
|---|---|---|
| Notifications: "Turn on here", "Send a test", "Today's reminders", "Turn off here" in You → Reminders | app | New buttons. Each device is turned on by you, on that device. |
| Reminder service understands V2 settings (times, off stays off, weekly review day, task and payment reminders) | `l27-push` function | Fixes a live bug: a V2 reminder switched off is still sent by the old service, because it counts any saved V2 setting as "on". |
| Reminder times and on/off become editable in the account | app, `pushV2` flag | Only after the new `l27-push` is in place. |
| Device linking: a new device shows a code, a signed-in device approves it | app + new `l27-link` function | Uses the Part A tables that are already live. No password or code is stored, only fingerprints. |
| "Sign out other devices" and "Change password" in You | app | Both are your taps; nothing runs by itself. |
| Supabase library hosted with the app, scripts from the app's own site only | app | One outside site fewer that could change the code that holds your sign-in. |
| Pod log screen left out, its readings kept | app | Same as live today. |
| Preview build files (`preview/`) | repo only | None: the live site doesn't use them. |

One database change, done separately with its own backup and approval: the linking tables and functions (`db/link/`). Your records are not touched by any step.

## Checks run on Jan 2 (all on sample data)
| Check | Result |
|---|---|
| App suites (14 files) | all pass, including 12 reminder-service checks and 7 notification checks |
| Database rules, Part A + Part B + both rollbacks (local Postgres 16 stand-in) | 105 of 105 |
| Restore | 14 of 14 |
| Sync engine, with and without Part B | 29 of 29, twice |
| Device linking against the real SQL | 7 of 7 |
| Encrypted backup format | 9 of 9 |
| Interaction tests in a real Chromium, branch preview | 70 of 70 |
| Layout, 28 screens at 360, 390, 768, 1280, 1600 px, real Chromium | 28 of 28 |
| Real phone | **Not done.** Notifications, linking and offline need your phone after release. |

## The steps, in order
### Step 1: deploy the new `l27-link` function
- What: create the Edge Function `l27-link` from `link/index.ts`, with "Verify JWT" **off** (the new device has no sign-in yet;
  the function checks the one-time secret itself).
- Live effect: none until step 4, because nothing calls it yet.
- Check: a POST with `{"action":"redeem","secret":"x"}` answers 400 "Bad request."
- Undo: delete the function.

### Step 2: deploy the updated `l27-push` function (same name, same schedule)
- What: replace the function's code with `push/index.ts` from this branch. Settings, keys, table and the 5-minute job stay.
- Live effect: from the next 5-minute run, reminders follow V2 settings. Nothing is sent twice: each reminder is still
  claimed once in `l27_push_sent`, and the keys for the 6 PM check, the Friday review, prayers, month start and ice box are
  the same as before.
- Check: the next run answers `{"ok":true,...}` in the function's logs; after step 4, "Today's reminders" lists today's
  reminders from your real settings without sending anything.
- Undo: put back `push/index.ts` from `main` (commit 16a810e).

### Step 2b: 15-second caller timeout for the reminder job (done)
- Approved Jan 2, 3:09 PM; applied 3:10 PM Cairo with `db/cron-timeout/1-apply.sql`, old job saved first. Only the
  timeout changed. Runs at 15:10, 15:15, 15:20 and 15:25: all 200 `{"ok":true,"users":1,"sent":0}`, no timeouts, no
  duplicates. Snapshot after: unchanged. No rollback. Undo: `db/cron-timeout/3-undo.sql`.

### Step 3: a fresh backup (your step)
- In the live app: You → Settings → "Back up your account" saves a file to the device. Keep it somewhere only you can
  open, because the file itself is not locked. The nightly server backup also runs at 2:30 AM Cairo.

### Step 4: merge `claude/v2-release` into `main` (proposal: docs/v2-step4-proposal.md)
- `claude/v2-release` is this branch plus one line in `config.js` (`pushV2: true`), which turns on the editable reminders.
- Live effect: GitHub Pages publishes it within a few minutes. Open the app once and it updates itself.
- Check on your phone: You → Reminders → Turn on here → a test arrives; "Today's reminders" shows today's list.
  Device linking stays hidden (`linkV2` is not set) until the real-device security tests pass; turning it on is its own step.
- Undo: revert the merge commit on `main`. No data moves either way; devices that turned notifications on stay on.

## Later, optional
- `L27_CRON_SECRET` on `l27-push` and the same header in the 5-minute job, so only the job can start a run.
- V3 to V7 stay on their branches until each passes its own gate. They are not part of this release.
