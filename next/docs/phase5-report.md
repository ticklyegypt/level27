# Phase 5 final report: Body module (Jan 1, 2027)

Preview only, in /next. The live app, the production database and Part B were not touched. Phase 6 has not started.

Marks: **Done** works and is tested. **Partly done** works with the limit named. **Deferred** is not built, on purpose.

## 1. Feature preservation checklist

Each item was checked by a browser interaction test (T#, numbered as on test.html?it=1) or a node test, on the preview.

| Feature | Still works | Checked by |
|---|---|---|
| Countdown, extra time kept on save | Yes | T42 |
| Prayer times and Faith XP | Yes | T3 |
| Pod log (no XP, numbers only) | Yes | T4, T5 |
| Water glasses | Yes | T2, journal T34 |
| A4 daily paper | Yes | screens node test (print view draws) |
| XP, levels, main task XP and undo | Yes | T1 |
| Olive tree and badges | Yes | screens node test (You screen draws) |
| Money left, expected, payments, savings as transfers, ice box | Yes | T9 to T17 |
| Sleep, steps, resting heart rate entry | Yes | T41, T36 |
| Habits and evening check-in | Yes | T43 |
| Friday check-in, tasks only after confirming | Yes | T59 |
| Today priorities, ideas, rollover, quick capture | Yes | T7, T8, T44 to T46 |
| Plan views, overdue, filters, reminders | Yes | T47 to T53 |
| V1 workouts shown in history and records | Yes | training node test, Progress history |
| Saving, offline, two devices, conflicts | Yes | T54 to T56, T60, T61 |
| Backup check and restore (nothing ticked first) | Yes | T57, T58, T62 |
| Keyboard and named controls on every screen | Yes | T63, T64 |
| Preview isolated from real data | Yes | T65 |

## 2. Pass, partly done or deferred for every requirement

### Section 1: decisions
| Requirement | Result |
|---|---|
| Walking, mobility and recovery tracked apart from strength | Done. Own card and counts; never change the stage (node test). |
| Starting exercises configurable, adult guidance, clearance first | Done. "Starting versions" appear only after clearance. |
| Manual rescheduling that keeps recovery | Done (T29, T30). |
| XP for consistency and safe choices, never a penalty | Done. Partial session 15, safe choice 10 once a day, steady week 20 once a week, never negative (T27, T39, T40). |
| Egypt ambulance 123 | Done. |
| New clearance after warning signs | Done (T39, T40). |

### Section 2: physical development
| Requirement | Result |
|---|---|
| Strength, endurance, cardio, mobility, technique, consistency, recovery | Done. |
| No calorie deficits, restrictive eating, appearance ratings or deadline-driven increases | Done. None exist in the code. |
| Six stages, moved by readiness and medical guidance, not by time | Done. Checks plus a button press; no dates decide it. |

### Section 3: workout
| Requirement | Result |
|---|---|
| Total, exercise and set timers | Done (T20). |
| Adjustable rest countdown | Done, ±15 s (T20). |
| Pause, resume, stop | Done (T22, T27). |
| Optional sound and vibration | Partly done. Works only while the app is open; vibration is not supported on iPhones. |
| Large accessible controls | Done. Layout check passes on all 20 screens at 5 widths. |
| Reps and sets recorded one by one | Done (T20, T25). |
| Partial, skipped and swapped exercises | Done (T24). |
| Previous performance shown | Done (T21). |
| Unfinished session saved automatically | Done (T23). |
| Timers correct after lock, app switch, refresh or reopen | Done in the preview (T23, timers use saved times). A real phone screen lock is not tested yet. |
| Recovery after accidental closure | Done (T23, T38). |
| Reusable templates within the stage limits | Done (T31). |
| Next set never starts by itself | Done (T20). |

### Section 4: calendar
| Requirement | Result |
|---|---|
| Week and month views | Done (T30). |
| Scheduled, done, partly done, moved and recovery days | Done. |
| Training days and unavailable days | Done (settings plus per-day "Mark as unavailable"). |
| Manual rescheduling | Partly done. The next session can move to any day that keeps recovery; later sessions follow in order and can't be moved one by one. |
| Preview of how a move affects later sessions | Done (T29). |
| Sequence kept | Done. |
| No duplicates, no short recovery | Done (T28, T29). |
| Undo | Done, last 10 changes (T29, T30). |
| Medical limits never bypassed | Done (T39). |

### Section 5: exercise library
All done (T32): 30 exercises, search by name, muscle or equipment, drawings, technique, muscles, equipment, easier and harder versions, common mistakes, safety limits. Bodyweight and pull-up bar only.

### Section 6: recovery center
All done (T33): sleep 14 days, energy and soreness from check-ins, resting heart rate 30 days, recent training, demanding days, check-ins, reasons for each piece of advice, "not a medical assessment" text, rest never costs XP.

### Section 7: food and energy
| Requirement | Result |
|---|---|
| Meals, water, energy through the day, body notes | Done (T34). |
| No calories, meal plans, body-fat targets or appearance | Done. |
| Age-appropriate and medical guidance | Partly done. The app gives no food advice of its own and points to a doctor or registered dietitian. |

### Section 8: progress
All done (T35 and node tests): history, planned against done sets, reps and holds over time, session length, records, charts per exercise, weekly and monthly consistency (first-version workouts now included in the weekly chart), recovery trends, monthly report, export as a spreadsheet (CSV) or a backup file (JSON). Wording compares without asking to beat anything.

### Section 9: watch data
| Requirement | Result |
|---|---|
| Import design ready for more sources | Done (docs/wearables.md). |
| Manual entry kept | Done. |
| File import | Partly done. A general spreadsheet file works (T36); Mi Fitness's own export format is not checked yet. |
| No scraping, no unverified claims | Done. |
| AI coaching, automatic watch sync | Deferred. |

### Section 10: data integrity
| Check | Result | Where |
|---|---|---|
| Offline workout logging | Done | Preview (T38) |
| Session kept after closing the app | Done | Preview (T23) |
| Timer recovery | Done | Preview (T23) |
| Sync across devices | Done in the preview's stand-in account | Preview (T37); real devices needed |
| No duplicate sessions | Done | Preview (T26, T28) |
| No duplicate XP | Done | Preview (T27, T40) |
| Old workout records kept | Done | Preview and node tests |
| Clashes between devices | Partly done. The sync engine's clash handling is tested in general and per record; no test makes two devices edit the same workout at once. | Preview |
| Swapped exercises handled | Done | Node test |
| Calendar moves and undo | Done | Preview (T29, T30) |
| Medical limits in every mode | Done: Program, Calendar, Library, templates and the Today tile | Preview (T39) |
| Works with the V2 sync and backups | Done: workouts and templates are synced records and are in backups | Node tests |

**Tests that need a live account or real devices:** offline and clash tests on two real phones, a real phone screen lock during rest, sound and vibration on his phone, and syncing workouts through his real account. V2 does not write to the production database yet (Part B is not run).

### Section 11: design
Done. Same design system, phone-first, big timers, few taps in a workout, drawings on every exercise, named controls, all 20 screens pass at 360, 390, 768, 1280 and 1600 px.

## 3. Regression tests
- Browser interaction tests: 65 of 65 pass.
- Layout check: all 20 screens pass at 5 widths.
- Node tests: training logic 31 of 31, screens 22 of 22, store 9 of 9.

## 4. Browser and device limits
- Rest alerts, sound and vibration work only while Level 27 is open. The screen is not kept awake.
- iPhones don't support vibration from a web app. Sound needs one tap on the page first.
- Timers are worked out from saved times, so they are right after the app comes back, but nothing rings while it's closed.
- Export downloads a file; on a phone the browser may show its share sheet.

## 5. Pending integrations
Mi Fitness export files, Health Connect (needs a small Android app), direct Redmi Watch sync (no official way), AI coaching. See docs/wearables.md.

## 6. Bugs and open decisions
Bugs fixed during this check: the Recovery card said "look fine from what you entered" when nothing was entered; the weekly chart left out first-version workouts; a timer showed 0:00 for half a second after each step. No failing tests remain.

Open decisions (current value in brackets):
1. Steady-week bonus [20 XP, from the second strength session in a week].
2. Safe-choice XP [10, once a day].
3. Templates count toward the stage's session total [yes].
4. Imported sleep goes on the date in the file [the morning he woke up].
5. An unavailable day shifts later sessions in order [yes].

## 7. Launch blockers
All five are still open. See LAUNCH-BLOCKERS.md. Phase 5 made no database change.
