# Money wallets: release proposal (prepared Jan 2, 2027, for your approval)

Branch `claude/money-wallets`, preview https://claude-money-wallets.level27-preview.pages.dev/next/ (sample data only).
It is built on `claude/v2-stabilization`, so it goes live after V2 (release step 4), as its own step with its own yes.

## What it adds
- Wallets: InstaPay / Bank, Cash with me, Cash at home, set up with the balances you count. Add, rename and archive more.
- Quick entry: Spend (amount, what for, category, wallet, time), Money in (source, wallet; a salary can also set the
  month's money by the 25th rule), Move (transfer with shortcuts), Count (balances, prefilled with what each should hold).
- Morning check-in: a "Money this morning" section. Evening check-in: "Your wallets tonight" before the month report.
- Differences are never guessed. Each one can be: one spend, several spends, spent but not sorted yet, later, money in,
  a transfer, a wrong count, or a correction. Explanations are timed just before the count, so nothing comes off twice.
- Reconciliation center, a wallets dashboard on Money, the wallet total on Today, and wallet analytics.
- "Pay now" asks which wallet paid; a bank import can be tagged with the wallet it came from (default: not specified).

## Database: no change needed
Everything is stored in the records the app already syncs (`days`, `settings`, `months` in `l27_docs`), as new fields
and lists with their own ids. No table, function, access rule or scheduled job changes, so there is no SQL to approve.
Checked: the live tables put no limit on record kinds or fields; the Part B guard and `l27_put` store any JSON record.

## Checks run (made-up amounts)
| Check | Result |
|---|---|
| Wallet tests, every item of your section 14 (`test/fixtures/wallets-results.txt`) | 106 of 106 as expected |
| Your own example, with your own figures (project folder only) | 12 of 12 as expected |
| All app suites | all pass |
| Interaction tests in a real Chromium, preview (70 earlier + 5 wallet tests through the real forms) | 75 of 75 |
| Layout, 28 screens at 360, 390, 768, 1280, 1600 px | 28 of 28 |
| Real phone | **Not done.** Quick entry and the check-ins need your phone. |

## Compatibility
- Older spending without a wallet stays as it is and shows as "Not specified". Nothing is moved or guessed.
- This month's money (income, carry-over, the 25th rule, payments, savings, forecast) works exactly as before; the
  tests confirm the month figures are identical before and after wallets are set up.
- Savings goals: money is set aside from spendable wallet money only for a goal you mark as kept in a wallet.
- One thing to know: a device still running the older app would count a salary logged into a wallet as extra money.
  Each device updates itself when opened, so open the app on the phone and the PC once after the release.

## Steps, each with its check and undo
1. Fresh backups: You → Settings → "Back up your account" on your device, and a server backup (`l27_backup_make`).
   Check: both saved. Undo: none needed.
2. Merge `claude/money-wallets` into `main` (after V2 step 4). Check: Money shows "Set up wallets"; nothing else moved.
   Undo: revert the merge. Wallet entries stay in your records and the older app ignores them (see the salary note).
3. You set up the wallets with the balances you count. Nothing is set up for you.

## Security
No new network calls, no outside services, no external AI. Wallet data stays in your own records under the same
access rules. The last wallet you used is remembered in memory for the visit only.
