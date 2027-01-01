# Overnight report, Jan 1–2, 2027

Nothing was merged to `main`, nothing was deployed, and the production database, sign-in settings and your records
were not touched. All work used synthetic data. Three branches, each built on the one before:

| Branch | What | Readiness |
|---|---|---|
| `claude/v2-stabilization` | Pod log restored, tests fixed, 16-area audit, report | **Ready for your review and merge** |
| `claude/v3-intelligence` | Ask Level 27: engine, checks, insights, drafts, screen | **Ready for review as a preview**; not for the account yet |
| `claude/v4-ecosystem` | Connector hub, synthetic calendar and Health Connect, statement import engine, Connections screen | **Foundations only**; no real connection |

Links: https://github.com/ticklyegypt/level27/tree/claude/v2-stabilization ·
https://github.com/ticklyegypt/level27/tree/claude/v3-intelligence · https://github.com/ticklyegypt/level27/tree/claude/v4-ecosystem

**No preview link for the branches.** GitHub Pages serves `main` only, so branch code isn't online anywhere, and I
couldn't measure the new screens' layout in a real browser. Everything else below was run.

## Tests, expected against actual
| Suite | Expected | Actual |
|---|---|---|
| Node app suites (V2) | all pass | 120 of 120 |
| V2 stabilization checks | all pass | 6 of 6 |
| V3 evaluation (20 curated questions + 29 edge cases) | all pass | 49 of 49 |
| V4 connectors and import | all pass | 22 of 22 |
| Database rules, Part A + B + rollbacks (stand-in) | all pass | 105 of 105 |
| Sync engine on the real SQL (with and without Part B) | all pass | 29 of 29, 29 of 29 |
| Restore | all pass | 14 of 14 |
| Backup file format | all pass | 9 of 9 |
| Browser interaction tests on **main**, live demo, real Chromium | 71 | 67 (2 pod log: feature missing; 2 outdated tests) |
| Layout on **main**, 28 screens × 5 widths | all pass | 28 of 28 |
| Browser interaction tests on the **V4 branch**, headless | 77 | 57; every pod log, V3 and V4 test passes; the 20 others need browser features jsdom lacks and pass on main |
| Layout of the branch screens | — | **Not run** (no deployed copy; installing a browser here isn't allowed) |
| ChatGPT's Playwright test (`phase7-browser.py`) | — | **Not run**, same reason |

## Findings that matter
1. **The pod log was removed from Today** by the V2 beta commit (`2bd4f7d`), so it's missing in the live app now. Your readings are still stored. Restored on the branch, with no XP.
2. **New devices can't turn on notifications in V2**, and task reminders only show while the app is open. Server reminders (6 PM check, Friday, prayers, month start, ice box) still reach phones that subscribed under V1, and they read V2's data correctly.
3. **Device linking isn't in the app**: the database half exists (Part A), the sign-in function and screens don't.
4. **Ending other sessions has no button**; a procedure is written, plus a proposal for "Sign out other devices".
5. **V1 is gone from the root** (replaced by a redirect). It can only come back from Git history.
6. No secret keys in the public code: only the publishable Supabase key.

## Monthly cost
$0 for everything built or proposed, within free allowances: built-in AI rules ($0), Workers AI free plan
(10,000 Neurons a day; over that it's refused, not billed), Supabase Edge Functions (500,000 calls a month),
Cloudflare Worker (100,000 requests a day), R2 (10 GB), your own Drive. The only possible one-off cost is a Google
Play developer registration if the Android app goes on the Play Store; sideloading costs nothing.

## Approvals needed
1. Merge `claude/v2-stabilization` into `main` (deploys the pod log fix and updated tests).
2. V2 notifications: add "Turn on notifications on this device" and task reminders to `l27-push` (a function redeploy; no SQL).
3. A way to see V3 and V4 online: a free Cloudflare Pages project linked to the repo gives each branch its own preview address (your step), or I can run them for you another way you prefer.
4. V3 AI: stay built-in only, or add Workers AI through a Worker you own.
5. When you want the calendar: a Google Cloud project in Personal mode (your step), then the read-only gateway.
6. On your phone: the Health Connect checks in `docs/v4/android.md`.

## Rollback
Each branch is separate; deleting a branch changes nothing live. After a merge: `git revert` the merge commit. No data
is moved or deleted by any of this work; import batches can be undone one by one.

## Next steps toward V5
Real-device V2 tests (offline, two devices at once), push for V2, device linking, then V3 in the account behind its
switch, then the calendar gateway, encrypted Drive backup and the Android companion.

Details: `docs/v2-stabilization.md`, `docs/v3/README.md`, `docs/v4/README.md`, `docs/v4/backup.md`, `docs/v4/android.md`,
`docs/security-procedures.md`, `db/proposals/v3-intelligence.sql`.
