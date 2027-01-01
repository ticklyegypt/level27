# Phase 6 report: Money management (Jan 1, 2027)

Preview only, in /next. The live app, the production database and Part B were not touched. Phase 7 has not started.

Marks: **Done** works and is tested. **Partly done** works with the limit named. **Deferred** is not built, on purpose.

## 1. Your existing money rules, kept

| Rule (your words, Jan 1) | Still holds | Checked by |
|---|---|---|
| The money entered is January's money; January payments already settled are not deducted | Yes. "Already settled" marks a payment settled before the month's money was set, and it does not come off again | T20, money node test "own versus before" |
| The leftover carries over each month | Yes. Carry-over = what was left (reported, or expected if no report), never below 0 | money node tests "carry-over", "reported carry-over" |
| A payment counts as paid only when you tap it | Yes. Nothing is marked paid by itself, the due day only shows "Past due day" | T13, T20 |
| Money left = actual reported balance minus spending logged after it, expected shown separately | Yes | T11, T12 |
| Same-day spending after a report counts (audit finding 30) | Yes. Fixed in V2 earlier (time of the report is kept); now covered by its own test. V1 still has it | money node test "finding 30" |
| Savings are transfers: spendable, allocated and total kept apart, no double counting | Yes | T14, T15, T16, money node test "savings" |
| Money set on or after the 25th belongs to next month | Yes | money node test "late rule" |

No stored record changes shape. New fields are only added: `incomes` on a day, `'before'` as a second value of a settled payment, and `src` / `batch` on imported rows. V1 data reads the same as before.

## 2. The nine priorities

| Priority | Mark | What is there |
|---|---|---|
| Accurate calculations | Done | 14 hand-checked money scenarios (node), 15 browser tests on Money. No rounding until the screen. |
| Income and expenses | Done | Change this month's income; "Other money in" for extra money (gift, refund, side work), with its day; each spend can be edited (amount, name, category, day) without counting twice. |
| Savings transfers | Done | Unchanged from Phase 4, still tested (T14 to T16). |
| Monthly carry-over | Done | As in section 1. Shown as "Carried from last month". |
| Debt and payment tracking | Done | Add, change and stop a payment plan: monthly amount, due day, from and to, total. Months left and amount remaining. Stopping keeps the history; nothing is deleted. |
| Spending analytics | Done | "Where it goes": each category this month beside what it usually costs in a whole month (average of up to 3 earlier months), each week of the month, weekday averages and the biggest spends. |
| Cash-flow forecast | Done | "Day by day to the 1st": money left each day to the end of the month, with unpaid payments on their due day and the lowest point. It ends on the same figure as the month-end forecast. |
| Bank statement import with duplicate detection | Partly done | CSV files only (see limits). Every row is shown before anything is saved. |
| Keep existing records and rules | Done | Section 1, T9 to T17 unchanged and passing. |

### Bank statement import, how it checks
- Reads English and Arabic column names, one amount column or separate debit and credit columns, and amounts like (300), 1,250.50, EGP 80- and 80,50.
- If a date could be day-first or month-first, it asks which, and shows both readings.
- Each row is sorted into one of four kinds before you save:
  - **New**: ticked if it is money out.
  - **Already imported**: the same row from an earlier file. Unticked, and cannot be saved twice.
  - **Twice in this file**: unticked.
  - **Maybe typed by hand**: a spend you entered yourself, in the same direction and for the same rounded amount within one day. Unticked.
- Money in from a statement (salary, transfers in) is unticked by default, so it is not counted on top of the income you already set.
- A category is guessed from the description and can be changed per row.
- Imported rows give no XP. One Undo removes the whole import. Files over 2 MB are refused.

## 3. Tests

| Check | Result |
|---|---|
| Browser interaction tests (test.html?it=1) | 71 of 71 pass, 6 new for Phase 6 (T18 to T23) |
| Layout check, 20 screens at 360, 390, 768, 1280 and 1600 px | All pass |
| Node tests | money 14, training 31, screens 22, store 9, all pass |

Fixed during the check: the weekly chart labelled the first week of January "Dec 26", because weeks run Saturday to Friday. A week that began in the previous month now shows from the 1st (node test added).

Needs a live account, so not tested here:
- Importing a real statement from your bank. The sample files are made up. Your bank's export may use other column names; the import refuses what it cannot read and says why.
- Money records syncing between two real phones. This is part of launch blocker 1.

## 4. Limits
- Statements: CSV only. A PDF statement is not read, and an Excel file has to be saved as CSV first.
- The forecast uses your usual income. "Other money in" counts for this month's money left, but not in the forecast for later months, because it is not regular.
- Category guesses use keywords in English and Arabic. Anything unclear goes to Other, and you can change it.
- The "maybe typed by hand" check looks one day either side. A spend entered two days off is not caught.

## 5. Decisions for you
1. Money in from a statement stays unticked unless you tick it. Keep that?
2. The "maybe typed by hand" window is one day either side. Keep one day, or make it two?
3. Stopping a payment plan ends it this month if this month is already settled, otherwise last month. Keep that?
4. The two buttons on an unsettled payment read "I settled it" (comes off this month's money) and "Already settled" (paid before the month's money was set). Are those words clear?

## 6. Recorded from your Phase 5 approval
- Phase 5 approved, with all five settings. Custom workout templates stay within the stage limits, count as strength for recovery, and cannot start while the program is off or paused for medical reasons (T37, T45).
- Six mandatory Phase 10 checks and the roadmap items are in LAUNCH-BLOCKERS.md.

## 7. Launch blockers
All five are still open. Phase 6 made no database change.
