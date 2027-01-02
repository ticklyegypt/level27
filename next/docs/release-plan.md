# Release plan: task management, money wallets and the Command Book (for your approval)

Prepared Jan 2, 2027 (Cairo). Branch `claude/v2-next`, preview https://claude-v2-next.level27-preview.pages.dev/next/
(made-up data only). Nothing here has been deployed. Each production step below waits for your yes.

## What goes live
1. **Task management** (approved in principle): edit, reschedule, duplicate, archive, delete with a confirmation,
   Undo, Recently deleted and Bring back. Nothing is ever removed for good. Deleting a done task takes its 10 XP back;
   bringing it back returns them once. Undo also gives back the main or secondary priority if that place is still free.
2. **Money wallets** (needs your approval of the migration behaviour below): InstaPay / Bank, Cash with me, Cash at
   home, transfers, morning and evening wallet checks, the reconciliation center.
3. **Command Book, second edition**: the refinements A to E from your review (sample PDFs in
   print-center/samples-v2/).
4. **Reminder service update** (`l27-push`, two lines): never reminds for a deleted or archived task.

## Wallet migration behaviour (what happens to your real records)
- No database change and no SQL. Wallets are new fields in the records the app already syncs.
- Nothing is moved, guessed or rewritten. Older spending without a wallet shows as "Not specified".
- No wallet is set up for you. Money shows "Set up wallets" until you count your balances yourself.
- This month's money (income, carry-over, the 25th rule, payments, savings) gives the same figures before and after.
- One thing to know: a device still on the older app would count a salary logged into a wallet as extra money.
  Each device updates itself when opened, so open Level 27 on the phone and the PC once after the release.

## Steps, in order, each with its check and its undo
| # | Step | Who | Check | Undo |
|---|---|---|---|---|
| 1 | Back up: You → Settings → "Back up your account" on your device, and a server backup (`l27_backup_make`) | You, then the coordinator | Both saved and readable | None needed |
| 2 | Deploy the reminder update: `push/index.ts` from the branch as `l27-push`, Verify JWT off as today | Coordinator | 15-minute log watch; records and scheduled jobs unchanged | Redeploy `push-v2/index.ts` (the code live now) |
| 3 | Merge `claude/v2-next` into `main` (GitHub Pages serves it within minutes) | Coordinator | Live app opens; Plan shows Archive and Recently deleted; Money shows "Set up wallets"; Print Center opens | `git revert -m 1 <merge>` and push; records stay as they are |
| 4 | Open Level 27 on the phone and the PC once | You | Both show the new version (offline copy l27v2-preview-44) | None needed |
| 5 | Real-device checks (below) | You | Each one as described | Steps 2 and 3 undo |

Step 2 is safe before step 3: on today's records (no deleted or archived tasks exist yet) the new code sends exactly
the same reminders, keys and times as the live code (checked on a whole made-up week).

## Real-device checks after the release
- Delete a made-up task on the phone; it leaves Today on the PC. Undo on the PC; it is back on the phone.
- A deleted task with a reminder sends nothing at its time; after Bring back, its reminder comes at the set time.
- Print Center on the PC: Today, a week and last month's report, with and without "Hide amounts".
- Set up wallets with the balances you count, log one spend, and do an evening wallet check.

## Test results (made-up data), full list in tests.txt
- App suites: all pass (print 26, tasks 20, wallets 16, reminder update 6 beside the live code, and the rest).
- Sync engine on a stand-in Postgres: 29 of 29 twice, device linking 7 of 7. Backup lock: 9 of 9.
- Command Book: 15 sample PDFs, 0 pages overflow, no amounts in the hidden copies' text or metadata.
- Real Chromium on the preview: interaction tests 79 of 79; Print Center checked by hand (a Compact-mode crash found and fixed).
- Not done: a real phone. Those checks are in the list above.

## What is not in this release
- Device linking stays off (linkV2 not set) until its real-device security tests pass.
- V3 to V8 stay on their own branches and previews.
