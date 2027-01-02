# Level 27 development report

Kept up to date during continuous development. Last update: **Jan 2, 2027, about 3:30 AM (Cairo)**.

Nothing was merged to `main`, nothing was deployed, and the production database, sign-in settings and your
records were not touched. All work used synthetic data. The live app (V2 on `main`) was not changed.

## Branches
| Branch | What's on it | Readiness |
|---|---|---|
| `claude/v2-stabilization` | Stabilization fixes; pod log screen taken out again (records kept); notification activation and task reminders; secure device linking, device list, sign out other devices, change password; isolated preview build | **Ready for your review.** Needs your deploy steps below before the new parts work on the account |
| `claude/v3-intelligence` | Ask Level 27 (local, always available) plus optional Workers AI with a hard daily cap | **Preview only** (sample data) |
| `claude/v4-ecosystem` | Connections hub; read-only Google Calendar gateway; CSV, Excel and PDF statement import; encrypted Drive backup client; Android companion source with widget | **Preview only.** Nothing connected |
| `claude/v5-agent` | Personal Agent: automations, approval queue, history with undo, pause and emergency stop | **Prototype, preview only** (sample data) |
| `claude/v6-simulation` | Life Simulation: money what-if (levers, months ahead, range, savings goals) | **First prototype, preview only** (sample data) |

Each branch is built on the one before, so V5 includes V4, V3 and V2's work.

## Previews (live since Jan 2, about 12:50 AM Cairo)
Cloudflare Pages project `level27-preview`, free plan. Each preview is the demo with sample data: no sign-in, every
network call blocked, no search indexing. The build refuses to run if any file mentions the Supabase project.
- Landing page: https://level27-preview.pages.dev/
- V2: https://claude-v2-stabilization.level27-preview.pages.dev/
- V3: https://claude-v3-intelligence.level27-preview.pages.dev/
- V4: https://claude-v4-ecosystem.level27-preview.pages.dev/
- V5: https://claude-v5-agent.level27-preview.pages.dev/ (agent at `/next/#/agent`)
- Test page on each: add `/next/test` (layout at 5 widths and the interaction tests)

## Real-browser results (Chromium, on the previews)
| Branch | Layout, 360 to 1600 px | Interaction tests |
|---|---|---|
| V2 | 28 of 28 screens | 70 of 70 |
| V3 | 29 of 29 screens | 74 of 74 |
| V4 | 30 of 30 screens | 77 of 77 |
| V5 (Jan 2, 1:25 AM) | 31 of 31 screens | 82 of 82 |
| V6 (Jan 2, with end-date, study and reminder what-ifs) | 32 of 32 screens | 85 of 85 |
| V7 (Jan 2, first part) | 33 of 33 screens | 86 of 86 |

Found and fixed during these runs:
- **Today showed "Long day" twice** on long days (the day type already says it). Fixed on V2, so it reaches the live app with the V2 merge.
- **Tests depended on the clock.** After midnight on a Saturday, Today rightly shows fewer ideas and no Friday check-in, so 11 tests failed. The tests now pin a Friday at noon in the demo only (the account page never reads it).
- **Demo reset kept the sample connections** in V4. Fixed.
- The preview blocked its own test page's frames. Fixed (same-site frames only).

## New since the overnight report
**V2**
- The pod log screen is out of Today again, as you decided. Stored pod readings stay; a test checks that no code deletes them.
- **Notifications:** You → Reminders now has Turn on here, Send a test and Turn off here, plus the list of devices that get reminders. Turning on in V2 also removes the old V1 subscription, so a reminder arrives once.
- **Background task reminders:** the reminder function (in the repo, not deployed) now sends task reminders and, if you turn them on, payment reminders. It respects V2's on/off settings, which the live function ignores. It skips deleted records and can require a secret for the nightly call.
- **Device linking:** a new device shows a code; you approve it on a signed-in device within 5 minutes; a few wrong tries lock it. Plus "Sign out other devices" and "Change password" (at least 12 characters). The server part is a new function, not deployed.

**V3**
- Workers AI as an optional second answerer. Local answers stay the default and the fallback. The Worker stops itself at 6,000 Neurons and 150 calls a day, below the free 10,000 Neurons, and on the free plan Cloudflare refuses use beyond the free amount, so the cost stays $0.

**V4**
- **Google Calendar:** a read-only gateway (events.readonly scope), tokens sealed on the server, never in the page. Handles paging, changes-only sync and full resync. Not deployed, not connected.
- **Statements:** pick a CSV, Excel (.xlsx) or text PDF file; it is read on the device and never uploaded. You choose the row with the column names. Empty Debit and Credit cells stay in place, headers repeated on later pages are skipped, password-protected Excel and scanned PDFs are refused with a plain message. Checked only with synthetic statements; a real bank file is still a Phase 10 check.
- **Drive backups:** an upload client limited to files it creates (drive.file). It uploads only encrypted backups, downloads each one again to check it, and keeps 7 daily, 4 weekly and 12 monthly copies. No Drive button yet, because it needs your Google project.
- **Android companion and widget:** Kotlin source that reads steps and sleep from Health Connect, read only, with **no internet permission**. It shares a file you import in Body → Import, so a value you typed still wins. The widget shows the countdown and today's steps. **This code has never been compiled:** the Android SDK can't be downloaded here.

## Workers AI: your checks before it touches your account
**Live since Jan 2** at `level27-ai.ticklyegypt.workers.dev`, Free plan, previews only, with your dedicated key set. "Tested" below means tested against the Worker's own code with a stand-in Workers AI; "**Verified live**" means seen on Cloudflare itself, from your phone.

**Live test, Jan 2 at 6:58 AM Cairo (Android Chrome, V3 preview, sample data):**
- Key check: requests with no key or a wrong key were refused (401).
- Answers: 4 of 4 came back, 3,408 ms on average in the browser (676 ms of that is the model's own time; the rest is the phone's network), about 2 Neurons each.
- Per-minute limit: of 12 sent at once, 6 answered and 6 were held back, so the 10-a-minute cap held on Cloudflare.
- Today so far: 41 calls, 131 Neurons of the 6,000 daily cap (the earlier failed runs count as calls but cost almost nothing).

**Fixed on the way there (all on V3, carried to V4 to V7):**
1. On a phone, tapping Save key emptied the key box before it was read, so the key was never saved.
2. The Worker called the budget store in a way Cloudflare only allows for a different kind of class, and the crash came back without CORS headers, so the phone saw "Failed to fetch". It now uses the store's fetch interface, and every error keeps its headers.
3. The model call asked for a JSON mode that needs a schema. It now asks for JSON in the prompt and reads it from the reply.
4. The model, Llama 3.2 3B, was retired by Cloudflare on Nov 20, 2026. It's now **IBM Granite 4.0 H Micro**, which also reports its real Neuron count.
5. The test now waits a minute between runs, because one run uses a whole minute's questions.

| Your check | Where it stands |
|---|---|
| Unauthorized requests can't use your allowance | **Tested, and verified live** for a missing and a wrong key. Every request needs your own preview key (a Worker secret you set, never in the page) or, later, your Supabase sign-in token for your user id, with its signature, expiry, project and role checked. Origin is only an extra filter. Missing, wrong, expired, other-user, other-project, anon-key, changed and unsigned tokens are all refused before any AI call. |
| Simultaneous requests against the daily budget | **Tested with a stand-in, verified live for the minute limit.** The count lives in a Durable Object (Free plan), which handles one request at a time: 200 requests at once against a 150-call day let exactly 150 through. The same burst against a plain KV counter went over, so KV was dropped. Live, 12 at once gave 6 answers and 6 held back (the other 4 of that minute's 10 were the test's own answers). The code can't go above 9,000 Neurons. |
| Answer accuracy against Level 27's own calculations | **Tested.** The AI only rewords the built-in answer. For every suggested question, the checked answer used only the built-in answer's numbers, and drafts always come from the built-in engine. |
| Exhausted quota, outages, invalid replies | **Tested.** Each ends in the built-in answer with a plain note: quota, outage, not JSON, invented numbers, claimed actions, missing key. |
| Local engine works on its own | **Tested.** On this device only (the default) sends nothing; a built-in answer takes about 0.08 ms. |
| No private information sent without permission | **Tested.** Only the question, the draft answer and the evidence cards go out. Health fields and day notes never do, and a source you turned off isn't sent. Nothing is sent unless you switch off "On this device only". |
| Billing stays off | **Per you, Jan 2 at 7:03 AM Cairo:** no Workers plan was bought; the only purchase on the Cloudflare account is the domain. So the account is on the free Workers plan, where use past the free 10,000 Neurons a day is refused, not billed. The Worker's own cap of 6,000 Neurons and 150 calls a day is the hard limit below that. The phone dashboard didn't show the Plans and Billing pages, so this wasn't read on screen. The domain purchase may have left a payment method on the account; that alone doesn't turn on paid Workers. |
| Speed and average compute | **Verified live.** About 3.4 seconds per answer on your phone, 0.7 seconds of it the model's own time, and about 2 Neurons a question. The 150-calls-a-day cap comes long before the 6,000-Neuron cap (150 questions is about 300 Neurons, 3% of the free 10,000). |

## V3 additions (Jan 2)
- "What should I do first today?" ranks open tasks with the reason for each. It reads only and moves nothing.
- Search: "find bank", "search for lunch" looks through task titles and notes and, where allowed, projects, learning and spending names. Never health fields or day notes.
- Yearly summaries: "Summarize last year", "How did this year go?", plus This year and Last year in the period picker.

## V5 additions (Jan 2, later)
- Builder: "On which days" (every day, not on long days, only on long days) and **Try it now**, which shows what would happen and changes nothing.
- Each automation shows when it runs next.
- Daily briefing: day type, tasks today and past due, main priority, the first steps in order, money left per day, countdown, an open check-in. Shorter on long days.
- Approval queue: tick which changes to make; the rest are noted as left out by you.
- History: filters and **Undo the last 24 hours** (newest first, never deletes).
- **Pause for 24 hours**, back on by itself.
- Offline and two devices: the same automation and slot always make the same run and task, so two devices that both ran it offline sync to one record.
- Tests: 17 rule checks.

## V6 Life Simulation (first prototype, Jan 2)
- **What if** screen (`#/sim`): spend more or less per day, extra income, a monthly amount to savings, a one-off cost, 3 to 12 months ahead, compared with no changes.
- Built on the Money screen's own forecast (a test checks they match), with a range from your slowest to fastest recent month, and savings goals worked out at the chosen pace.
- **If your end date moves:** add or take off days and see the new end date, days left and long days left, counted the same way as the countdown on Today. The real date doesn't change.
- **Learning at this pace:** type the hours a week you can give and your own guess of hours left for each course or book, and see a finish date for each, one after another. Nothing is guessed for an item with no hours typed.
- **Hand-off to the Personal Agent:** when you try a savings amount, or money gets tight, it offers a reminder. The button opens the V5 automation builder filled in; nothing is saved until you check it and tap Save. Only reminders are offered, which change no records.
- Reads only; every result says it's a projection, not advice. Design notes: `docs/v6/architecture.md`.
- Tests: 14 rule checks, 3 screen checks.

## V7 Adaptive Life OS (first part, Jan 2)
Built on its own branch (`claude/v7-adaptive`), on sample data only.
- **Fit it to me** screen: ideas from your last 4 weeks of records. It offers an earlier check-in reminder when long-day check-ins are mostly missed, sending tasks that have moved for 2 weeks or more back to the Inbox, and turning on the savings goal reminder when a goal has a date coming up.
- Each idea shows what it saw, with counts, and the exact change. Nothing changes until you confirm. If you changed something yourself since, your version is kept. Every change has Undo. "Not now" keeps an idea away for 30 days.
- Readiness gates for V5, V6 and V7 are in `docs/v7/architecture.md`. V8 is not started: it needs V2 live and V4 connections verified on your devices first.
- Tests: 5 rule checks, 1 screen check.

## V5 Personal Agent (prototype, Jan 2)
Built on its own branch, on sample data only. Nothing here sends, pays or contacts anyone.
- **Triggers:** every day, week or month at a time; when a task is past its day; when the evening check-in isn't done; when money left falls below an amount.
- **Actions:** briefing for today, reminder, draft plan for the week, add a task, move past-due tasks to today.
- **Permissions:** briefings, reminders and drafts write only inside the run. Adding a task asks first unless you set that automation to "Run without asking". Moving tasks always waits in the approval queue, and the builder won't allow otherwise.
- **Approval queue:** shows exactly what would change. Approving works it out again from your records at that moment, so a task you moved yourself isn't moved back. Unanswered approvals expire after 7 days.
- **History and undo:** every run is kept with what it did. Undo puts moved tasks back and marks added tasks dropped; it never deletes, and leaves anything you changed since.
- **Failure recovery:** a run is all or nothing. If a step fails, earlier steps are undone and Try again is offered.
- **Pause and emergency stop:** pause stops all runs. Emergency stop, after a confirmation, switches every automation off and cancels waiting approvals. Clearing it leaves everything paused until you resume.
- Missed daily runs are not made up; a weekly or monthly one runs once, late.
- Tests: 10 rule checks, 4 screen checks.

## Tests, expected against actual (V4 branch, which includes V2 and V3)
| Suite | Expected | Actual |
|---|---|---|
| Node app suites (22 files on V5) | all pass | all pass, including 16 Worker checks, 6 end-to-end AI checks and 10 agent checks |
| Database rules, Part A + B + rollbacks (stand-in) | all pass | 105 of 105 |
| Sync engine on the real SQL, with and without Part B | all pass | 29 of 29, 29 of 29 |
| Device linking on the stand-in database | all pass | 7 of 7 |
| Calendar connections table rules on the stand-in | all pass | 5 of 5 checks |
| Headless screen runner (jsdom, V5) | all screen tests | 62 of 82; the 20 misses are page reloads and layout that jsdom can't do |
| Layout and interaction tests in a real browser | all pass | V2 70/70, V3 74/74, V4 77/77, V5 82/82; every screen passes at 5 widths |

## Your checklist
Each step is free. None is needed for the live app to keep working. I've done everything up to these points.

**Previews (to review V2–V4 on a phone)**
1. ~~Cloudflare Pages project~~ **Done Jan 2.** Connected through the Cloudflare connector; previews are live (links above).
2. ~~Your dedicated AI key~~ **Done Jan 2**, and the live test passed. Billing: per you, no Workers plan was bought (only the domain). If you're ever at a computer, Workers & Pages should say Free; never choose Workers Paid, so the free limit stays a hard stop.

**V2 account features (each needs your yes before I'd touch production)**
3. **Deploy the new reminder function** (`push/index.ts` → `l27-push`), then turn on `pushV2` in `config.js`. Optional: set `L27_CRON_SECRET` and the matching header in the nightly job.
4. **Deploy the device-linking function** (`link/index.ts` → `l27-link`). It uses the database functions already added in Phase 3.
5. **Merge V2 to `main`** when you're happy with the preview. I'll prepare the merge request on your word.

**V4 connections (later, each one only when you choose)**
6. **Google Cloud project** in Personal mode with you as the only test user: one OAuth client for Calendar (read only) and Drive (drive.file). Send me nothing secret; you put the client secret into Supabase secrets yourself.
7. **Calendar database table:** review and run `next/db/proposals/v4-connections.sql`, after a fresh backup. I'll walk you through it first.
8. **Token-sealing secret** `L27_TOKEN_KEY` in Supabase secrets (you make it; I never see it), then deploy `calendar/index.ts` → `l27-calendar`.
9. *(Optional)* V3's learning table: `next/db/proposals/v3-intelligence.sql`, same process.

**On your phone**
10. Settings → Health Connect: is Mi Fitness listed, and does it write steps and sleep? This decides whether the companion is worth building.
11. If yes: install Android Studio on the laptop, open `android/`, build the APK and install it (no Play Store account needed). Expect small fixes on the first build.
12. Phase 10 checks still open: two phones editing at once, offline sync, a real bank statement, screen lock during a workout timer.

## Still decided against or waiting
- No WhatsApp integration. No bank connections or bank credentials. No mailbox copy.
- The companion can't show tasks or money in its widget, since it has no sign-in. A direct sync would need your yes.
- Mi Fitness → Health Connect is unconfirmed until step 10.
