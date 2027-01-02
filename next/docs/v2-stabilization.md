# V2 stabilization report (overnight, Jan 1–2, 2027)

Branch: `claude/v2-stabilization` (from main `16a810e`). Nothing was merged to main, nothing was deployed,
and the production database and sign-in settings were not touched. All tests use synthetic data.

## What changed on the branch
1. **Pod log screen: left out, by your decision (Jan 1, 11:02 PM).** The V2 beta had removed it from Today; I restored it
   overnight, and you asked to exclude it again and keep the history. The branch now matches main on Today: no pod screen.
   The stored readings (`days[].pod`) are kept, and a test checks that no code deletes or blanks them.
2. **Two browser tests brought up to date.** The watch entry is now the morning check-in (`#morning-form`), and the
   evening check-in has 6 steps, not 7. The app behaved correctly; the tests were out of date.
3. **Database and sync test harnesses fixed.** They read the SQL from the repo (not a temp copy) and take the fresh
   backup that the current Part B now requires before it runs.
4. **New tests:** `test/app/stabilization.test.mjs` (6 checks) and `test/dom/run.mjs`, a headless runner for the
   71 browser interaction tests so branch code can be checked without a deployed copy.

## Test results

| Suite | Where it ran | Result |
|---|---|---|
| Node app suites (checkins, launch, money, phase7, phase7-render, root-entry, screens, store, training) | local, branch | 9+8+13+12+12+4+22+9+31 = **120 of 120 pass** |
| Stabilization checks (new) | local, branch | **6 of 6 pass** |
| Database security and write rules (`db/run-tests.sh`, Part A + Part B + both rollbacks) | local Postgres 16 stand-in | **105 of 105 pass** |
| Sync engine against the real SQL (`test/sync/run.sh`) | local stand-in, Part A only and with Part B | **29 of 29** and **29 of 29** |
| Restore tests (`db/run-restore-tests.sh`) | local stand-in | **14 of 14 pass** |
| Encrypted backup format (`test/backup/crypt.test.mjs`) | local, synthetic backup | **9 of 9 pass** |
| Browser interaction tests (`test.html?it=1`) on **main** | live demo, real Chromium | **67 of 71**: 2 pod log tests (screen removed), 2 outdated tests. The pod tests are now replaced by one that checks the readings stay stored |
| Layout check, 28 screens at 360/390/768/1280/1600 on **main** | live demo, real Chromium | **28 of 28 pass** |
| Browser interaction tests on the **branch** | headless (jsdom) | 51 of 71. Both pod log tests and both updated tests pass. The 20 others need things jsdom lacks (file drop, Blob.text, real reloads, Cache Storage, date and number field validation); all 20 pass in the real browser on main and the branch did not touch that code |
| Layout check on the branch | — | **Not run.** Branch code isn't deployed anywhere a real browser can reach, and installing a browser here isn't allowed |
| `test/app/phase7-browser.py` (ChatGPT's Playwright test) | — | **Not run**, same reason |

"45 of 45 tests" in the mission matches no single suite; the full count on the branch is 283 automated checks run plus 71 browser tests.

## The 16 areas

| # | Area | State | Evidence / gap |
|---|---|---|---|
| 1 | Offline sync on real devices | Logic verified, **device test not done** | Outbox, retries, restart-safe queue pass in sync and browser tests. Needs a real phone in airplane mode. |
| 2 | Simultaneous edits, conflicts | Verified in tests | Three-way merge by field; lists with ids combine (learning, career items, timeline now covered); true clashes kept for review. Two real devices still to try. |
| 3 | One-time device linking | **Not built in the app** | Database half exists (Part A: hashed codes, expiry, attempt limits). The server function that signs the new device in, and the screens, don't exist. Proposal below. |
| 4 | Password rotation, ending old sessions | **Procedure only** | Steps written in `docs/security-procedures.md`. Only you can do them. |
| 5 | Encrypted independent backup and restore | Partly | Manual encrypted export works and is tested. Automatic external copies (Drive/USB) aren't built; V4 design in `docs/v4/backup.md`. |
| 6 | Backup integrity | Verified | Checksums and record-by-record match pass; wrong files are refused. |
| 7 | Sign-in and account isolation | Verified | Row security tests for owner / other user / signed-out pass; each account gets its own device storage; the demo never loads the account code. |
| 8 | Service worker updates | Verified by reading | Network-first with a fresh check every load; old caches removed; every script is in the offline list (now tested). The root worker only shows notifications. |
| 9 | Reminders, duplicates | **Gap found** | Server reminders (6 PM check, Friday, prayers, month start, ice box) still reach phones that subscribed in V1, and read V2's data correctly, with duplicate protection. But V2 has **no way to subscribe a new device to notifications**, and **task reminders only show while the app is open**. Reminder settings are read-only in the account. |
| 10 | Responsive layout | Verified on main | 28 screens at 5 widths pass. The restored pod card uses the same grid slot as before; re-check after deploy. |
| 11 | Morning, evening, weekly check-ins | Verified | Tests updated and passing (morning sleep limit, evening 6 steps and 15 XP once, Friday 8 steps). |
| 12 | Statement import duplicates | Verified | Re-importing the same statement adds nothing; possible duplicates within 2 days stay unticked. |
| 13 | Career records and learning sync | Verified in tests | See #2; each entry has an id so two devices' additions are combined. |
| 14 | Selective restore | Verified | Nothing ticked by default; newer records never replaced unless ticked; 14 restore tests pass. |
| 15 | Performance and accessibility | Verified on main | Keyboard, focus and names checks pass; contrast measured per screen. No heavy work found on the main thread. |
| 16 | Workouts, interrupted sessions, timers | Verified | Timers survive close and reopen, one session at a time, stop saves partial work, "I feel unwell" pauses training, clearance gate intact. |

## Other findings
- **V1 is gone from the root.** `cdf208a` replaced the 951-line V1 page with a redirect. It can be brought back from Git if needed, but the "old versions stay read-only for rollback" rule from Jan 1 now rests on Git history alone.
- `test/app/node_modules` and `test/sync/node_modules` are in `.gitignore`; test tools must be installed before running (`npm i fake-indexeddb pg`, plus `jsdom` for the headless runner).

## Proposals that need your yes (nothing applied)
1. **Push for V2:** add "Turn on notifications on this device" in You, using the existing `l27-push` function and `l27_push_subs` table (no SQL change), and teach the function about task reminders (`l27-push` redeploy).
2. **Device linking:** a small `l27-link` server function plus two screens, using the Part A tables as designed.
3. **Reminder settings editable** in the account (today they're read-only).
4. **"Sign out other devices"** in You, using the client's `signOut({ scope: 'others' })`, so ending old sessions doesn't need the dashboard.

## Rollback
The branch is separate; deleting it changes nothing live. After a merge, `git revert` the merge commit; no data moves either way.

## Review, Jan 1 late evening: the Supabase library is hosted with the app
The account page loaded `supabase-js` from cdn.jsdelivr.net with no hash check, and its security policy allowed
scripts from anywhere on that CDN. The same version (2.119.2, from npm, unchanged) is now in `next/vendor/supabase/`,
its hash is recorded and tested, and the page allows scripts from its own site only. One less outside site can change
the code that holds your sign-in. `test/app/vendor.test.mjs`, 3 of 3.
