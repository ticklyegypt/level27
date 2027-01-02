# Level 27 V2 changelog

The V2 preview lives only in /next. The live app at the root is not changed by any entry here.

## Task management (Jan 2, 2027, branch claude/task-manage, preview only)

### Added
- Every task row in Plan, and on Today, has an options menu: priorities, Move to tomorrow, Reschedule (today, tomorrow, in 2 days, in a week or any day), Edit all details, Duplicate, Let it go, Archive and Delete.
- Delete asks first and says what happens: the XP of a done task, its reminder, its project and today's priorities. Undo on the message brings it back. The edit form has a Delete button too (it asks first as well).
- Plan > Recently deleted lists deleted tasks, newest first, with Bring back. They stay there; nothing is removed for good.
- Plan > Archive lists archived tasks, with Take out and Delete.

### Rules
- Archive and delete are fields on the task record (archived/archivedAt, deleted/deletedAt). No task record is removed, so a deletion reaches other devices through the normal record merge and can be undone on any of them.
- XP: deleting a done task takes its 10 XP back from the day it was done; bringing it back gives exactly that back, once. Archiving changes no XP. Duplicating gives none. Planning XP (Inbox capture, planning an idea, letting go) stays.
- Deleted tasks are left out of Today, every Plan view, project progress, badges, reports, insights, ideas, the check-ins and reminders. Archived tasks are left out of Today, Plan and reminders; a finished one still counts in history, badges and reports.
- A deleted or archived task keeps its reminder time aside, so no reminder is sent, by the sender running today on the account too. Bringing it back or taking it out of the Archive puts the reminder back.
- There are no recurring tasks in the app, so there is no "this one or the series" choice.

### Reminder sender
- push/index.ts also skips deleted and archived tasks. This is written and tested only; deploying it is a separate production step that needs approval. Until then, the reminder kept aside already stops those reminders.

### Tests
- test/app/tasks-manage.test.mjs: 15 checks. Browser interaction tests: 4 new (delete with confirmation and Undo, XP through delete and restore, archive and duplicate, the form's Delete).

## Phase 6: Money management (Jan 1, 2027, preview only)

### Phase 5 approval recorded
- All five Phase 5 settings accepted. Custom workout templates respect progression, recovery and medical limits.
- Six mandatory Phase 10 checks and four future-version items added to LAUNCH-BLOCKERS.md.

### Money
- Other money in (gift, refund, side work) on its own day; it counts toward Money left after a report.
- Each spend can be edited without being counted twice.
- Payment plans can be added, changed and stopped. History stays; nothing is deleted.
- "Already settled" marks a payment that was paid before the month's money was set, so it is not taken off twice.
- Where it goes: categories this month against their usual whole-month cost, weeks, weekdays and biggest spends.
- Day by day to the 1st: money left each day, payments on their due day, the lowest point.
- Bank statement import (CSV): rows checked first, duplicates and hand-typed matches unticked, money in unticked, one Undo for the whole import, no XP.
- Existing rules kept: January payments not deducted, leftover carries over, paid only when tapped, Money left from the report, savings as transfers, same-day spending after a report counts.

### Fixed during the check
- The first week of a month no longer shows the previous month's date.

### Database changes
- None. Part B was not run. The live app was not changed.

### Tests
- Browser interaction tests: 71 of 71. Layout check: all 20 screens at 5 widths. Node tests: money 14, training 31, screens 22, store 9, all pass.
- Full report: docs/phase6-report.md.

## Phase 5 final refinements (Jan 1, 2027, preview only)

### Body module
- Walking, mobility and logged activity have their own card and never change the strength stage.
- Calendar: week and month views, done, partly done, planned, easy, moved and unavailable days, a preview before moving, undo for the last 10 changes.
- Exercise library: 30 exercises with search, drawings, technique, muscles, equipment, easier and harder versions, mistakes and safety.
- Recovery center: sleep, resting heart rate, check-ins, recent training, demanding days, and the reasons behind each piece of advice.
- Food and energy journal: meals, water, energy three times a day, a note. No calories, no targets, no XP.
- Progress: records, consistency by week and month, a monthly report, export as CSV or JSON.
- Reusable templates within the stage limits.
- Last time's result shows during each exercise, as a guide and not a target.
- One session a day and one running at a time. Saving a session twice is blocked.
- Safe choices earn XP: resting when the check says so, or stopping when unwell (10, once a day). A steady week earns 20 once a week. XP never goes down for rest.
- A warning sign before a session pauses the program until clearance is recorded again.
- Watch data from a spreadsheet file, checked before saving; days already entered are kept.

### Fixed during the final check
- The Recovery card no longer says "look fine from what you entered" when nothing was entered.
- The weekly consistency chart includes first-version workouts.
- Workout timers show the right time straight after each step.

### Database changes
- None. Part B was not run. The live app was not changed.

### Tests
- Browser interaction tests: 65 of 65. Layout check: all 20 screens at 5 widths. Node tests: training 31, screens 22, store 9, all pass.
- Full report: docs/phase5-report.md.

## Phase 5: Body, an adaptive training program (Jan 1, 2027, preview only)

### Phase 4 decisions applied
- Friday check-in: next week's priorities become tasks only after "Add them as tasks?" is confirmed.
- Ideas for today: three on long days, six on other days.
- Reminders on a task with no due day need a reminder day and a reminder time.
- Restore: nothing is ticked at first. "Select all" shows what it would pick and asks before ticking.

### Training program
- Off until medical clearance is recorded (a tick, the date, optional doctor and limits). Until then: log an activity, browse the exercises, keep sleep and steps.
- Warning signs listed on the Body screen. Any sign before a session means no training that day. "I feel unwell" during a session stops it, saves what was done and pauses the program until clearance is recorded again.
- Six stages: Foundation, Consistency, Endurance, Strength, Movement technique, Performance review. Moving on needs the checks to pass and a press of the button. Going back a stage is always possible.
- Bodyweight and pull-up bar exercises in ladders from easiest to hardest, each with line drawings and an easier option.
- Sessions follow a sequence (A, B, and easy C days), not fixed weekdays. Strength sessions are at least 2 days apart. A missed session stays next and is never doubled. Moving a session only offers days that keep the recovery time, and long days can be avoided.
- Readiness check before each session: sleep, demanding day, energy, soreness, warning signs. Advice is full, lighter, rest or stop.
- Level changes are only suggested, from technique, effort and reps in the last two sessions. Nothing changes until "Use it" is pressed.

### Workout
- Guided mode (one set at a time) and manual mode (type the sets).
- Total, exercise and set timers, and a rest countdown that can be changed by 15 seconds.
- Rest never starts the next set by itself. The app waits for "Start set".
- Pause, resume and stop at any time. Stopping saves the session as partly done with no penalty. An unfinished session survives closing the app.
- Each exercise is done, partly done, skipped or swapped for an easier version.
- Optional sound and vibration at the end of rest.
- After the session: effort 1 to 10, any pain, a note. Recovery is asked the next day.

### Progress
- History of real sessions (first-version workouts included), reps and holds over time for each exercise, planned against done sets, session time, and effort and recovery.
- No body measurements, photos or appearance ratings.

### Research
- Sources and how each is used: docs/training-references.md.

### Database changes
- None. Part B was not run. The live app was not changed.

### Tests
- Browser interaction tests: 53 of 53 (11 new for Body, plus reminder day, Friday confirm and restore Select all).
- Layout check: all 15 screens pass at 360, 390, 768, 1280 and 1600 px.
- Node tests: store 9 of 9, screens 22 of 22, training logic 16 of 16.

### Known limits
- Timers, sound and vibration work only while the app is open.
- The preview's account is a stand-in inside the browser.
- The drawings are simple line drawings, not videos.
- The guidance is for adults aged 18 to 64.
- The launch blockers in LAUNCH-BLOCKERS.md are still open.

## Phase 4: Today and Plan (Jan 1, 2027, preview only)

### Today
- Overview: date, day type, work yes or no, long day, training or rest day, a Light day switch, level and XP today.
- Countdown card: days and weeks left, percent, service days done and left, this month's count, next milestones, extra time, and a timeline bar. Editing the countdown keeps a log of the last 20 versions with Undo and "Use again".
- Priorities: one main and two secondary slots, each with Pick and New. "Also today" and "Completed" lists. Changing a priority never deletes a task.
- Tiles: money left (with expected beside it), workout, water, yesterday's steps, last night's sleep.
- Ideas for today: six ideas with Add or Do today, Not today, Undo, Different ideas and Hide. Built from the day type, open tasks, the Inbox, career step, savings goal, payments due, ice box, habits, prayers and water. They stay the same until you ask for different ones.
- Evening check-in in seven steps (tasks, money left, habits and prayers, sleep and water, optional watch numbers, a note, one improvement and tomorrow's main task). Ends with a summary with no scolding.
- Banners across the top for reminders, last night's improvement, the check-in and the Friday check-in.
- Kept from before: prayer times, water, pod log, quick capture, task rollover ("Moved N days"), printed daily paper, breathing.

### Plan
- Views: Today, Tomorrow, Upcoming, Overdue, Inbox, Completed, Projects, Week and Month, with counts on the tabs.
- Filters for Personal and Work, and search.
- Full task form: title, notes, due day, reminder time (refused with no due day), personal or work, category, priority, status (open, doing, waiting, done, dropped), project, done date, priority rank.
- Projects: name, description, dates, status, priority, tasks, progress and notes, with "Link a task".
- Overdue: "Plan on" a new day, or "Let go" (kept in history, never deleted).
- Friday check-in in eight steps: look back, priorities, unfinished tasks, habits, money, career, next week's three priorities, reflection. The three priorities can become tasks.
- Keyboard: n for a new task, / for search, arrow keys on the tabs, Escape closes sheets.
- In-app reminders while the app is open.

### Saving and sync
- The preview now runs on the real Phase 3 sync engine, against a stand-in account kept inside the browser. Changes wait offline, survive closing the app, send once, and clashes between two devices are kept for review.
- Restore: preview every record in a backup, pick single records, and records changed after the backup are never replaced unless you tick them. A copy is kept before each restore, with Undo.
- Server restore scripts (not run): db/live/restore-1-preview.sql is read-only; db/live/restore-2-selected.sql makes a fresh backup first, skips newer changes unless named, never deletes, and undoes everything if a check fails.

### Database changes
- None. Part B was not run.

### Tests
- Browser interaction tests: 41 of 41.
- Layout check: all 15 screens pass at 360, 390, 768, 1280 and 1600 px.
- Node tests: store 9 of 9, screens 22 of 22, sync engine 29 of 29 (with Part A and with Part A plus B), backup encryption 9 of 9.
- Server restore scripts on the stand-in database: 14 of 14.

### Known limits
- Reminders show only while the app is open. Push reminders come with a later phase.
- The preview's account is a stand-in inside the browser. It never reaches the real account.
- The launch blockers in LAUNCH-BLOCKERS.md are still open.

## Phase 7 — review branch (Jan 1, 2027)
- Generic six-field career preparation with optional schedule, ratings, notes, comparison and explicitly linked Plan tasks; original four-track path retained.
- Career criteria, learner/editor, certificate and portfolio tracker, job applications, CV checklist and editable timeline.
- Weekly/monthly reports and local JSON export; 20 descriptive badges.
- Approved Money refinements: two-day possible-duplicate window, payment wording, optional income classification, paid amount/date snapshots and repeat guards.
- 24 focused local tests and 12 inherited pure Money checks passed. Browser, full store regression and production validation pending. See docs/phase7-report.md.

## Authenticated V2 beta
- Separate account entry; connect to existing project without copying real data into preview.
- Fix legacy settings record key, old savings balance, old money report and sync conflicts.
- Local insights, install manifest and static offline cache, initial account screen/PIN guard.
- Original app remains available until production cutover checks pass.

## V2 Part B database cutover
- Safe-write RPC becomes the sole client write route for documents.
- Direct legacy writes and permanent deletes blocked. Account deletion restricted.
- Fresh backup and database consistency checks passed; real-client post-cutover save verification pending.
