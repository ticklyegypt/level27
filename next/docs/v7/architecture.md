# V7 Adaptive Life OS: design notes and readiness gates

Branch `claude/v7-adaptive`, built on V6. Preview only, on sample data. Nothing here is connected to the real account.

## What V7 is for
Level 27 notices patterns in your own records and offers small changes to how it works for you. It suggests; you decide.

## First part (built)
- `js/adapt/engine.js`, pure functions with no screen code, and the **Fit it to me** screen (`#/adapt`, from You).
- Four patterns, over the last 4 weeks (10 weeks for the weekly review):
  1. **Evening check-in on long days:** if you do it on half or fewer of your long days, and clearly less than on other days, it offers to move the reminder 2 hours earlier (never before noon).
  2. **Tasks that keep moving:** open tasks that have moved for 14 days or more (not your main priority, at most 5) can go back to the Inbox with no day. Nothing is deleted.
  3. **Savings goal reminder:** a goal with a date in the next 6 months while that reminder is off.
  4. **Weekly review day:** if at least 3 of your last 4 to 6 weekly reviews were done on another weekday than the reminder's, it offers to move the reminder to that day, at the same time.
- Each idea shows what it saw, with the counts, and the exact change.
- **Nothing changes until you confirm** on a review sheet. Each change is checked against your record at that moment: if you changed it yourself since, your version is kept.
- **History and Undo:** every change is kept with the old value. Undo puts back only what is still as the change left it, once.
- **Not now** keeps that idea away for 30 days.
- Too little data (under 10 logged days, or under 4 long days) means no idea, rather than a guess.
- Tests: 6 rule checks (`test/app/v7.test.mjs`), 1 screen check.

## Not in V7, on purpose
- No health, medicine or money advice, and no changes to money records.
- No automatic changes without a confirmation, and no new permissions.
- No AI: the patterns are plain counts. An AI explanation could be added later only beside the count, as V3 does.

## Readiness gates
A version moves toward your real account only when every line is true and you approve it.

| Gate | V5 Agent | V6 What if | V7 Fit it to me |
|---|---|---|---|
| Rule checks pass | 17 of 17 | 14 of 14 | 6 of 6 |
| Real-browser interactions and layout at 5 widths | 82 of 82, 31 screens | 85 of 85, 32 screens | 86 of 86, 33 screens |
| Nothing changes without a confirmation | yes | reads only | yes |
| Every change can be undone | yes | nothing to undo | yes |
| Your own changes are never overwritten | yes | n/a | yes |
| Works offline | yes | yes | yes |
| Tested on your real phone | no | no | no |
| Tested with a copy of your real data (with your yes) | no | no | no |
| V2 is live first | no | no | no |

The last three rows need you, and none of them can start before V2 reaches the live app with your approval.

## V8 Unified Personal Ecosystem
Not started. It depends on V2 being live and on the V4 connections (calendar, imports, backups, phone) being verified on your real devices. Until then there is nothing safe to build for it.

## V5, V6 and V7 together (`test/app/together.test.mjs`, 5 of 5, Jan 2)
- A V6 what-if becomes a V5 automation only through the V5 builder's own checks; a reminder run changes no record.
- V7 changes reminder settings only; V5 automations and runs are untouched; V7 undo puts every value back.
- Emergency stop covers automations made from what-ifs, and no V7 change turns them back on.
- A task V7 sends back to the Inbox is not pulled to today by the V5 past-due sweep; moving tasks always waits for your OK.
- Two devices offline make one run; what-ifs read the same records afterwards.
