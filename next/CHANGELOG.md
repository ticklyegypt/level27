# Level 27 V2 changelog

The V2 preview lives only in /next. The live app at the root is not changed by any entry here.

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
