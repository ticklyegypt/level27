# Level 27 development report

Kept up to date during continuous development. Last update: **Jan 2, 2027, about 1 AM (Cairo)**.

Nothing was merged to `main`, nothing was deployed, and the production database, sign-in settings and your
records were not touched. All work used synthetic data. The live app (V2 on `main`) was not changed.

## Branches
| Branch | What's on it | Readiness |
|---|---|---|
| `claude/v2-stabilization` | Stabilization fixes; pod log screen taken out again (records kept); notification activation and task reminders; secure device linking, device list, sign out other devices, change password; isolated preview build | **Ready for your review.** Needs your deploy steps below before the new parts work on the account |
| `claude/v3-intelligence` | Ask Level 27 (local, always available) plus optional Workers AI with a hard daily cap | **Preview only** (sample data) |
| `claude/v4-ecosystem` | Connections hub; read-only Google Calendar gateway; CSV, Excel and PDF statement import; encrypted Drive backup client; Android companion source with widget | **Preview only.** Nothing connected |

Each branch is built on the one before, so V4 includes V3 and V2's work.

## Previews (live since Jan 2, about 12:50 AM Cairo)
Cloudflare Pages project `level27-preview`, free plan. Each preview is the demo with sample data: no sign-in, every
network call blocked, no search indexing. The build refuses to run if any file mentions the Supabase project.
- Landing page: https://level27-preview.pages.dev/
- V2: https://claude-v2-stabilization.level27-preview.pages.dev/
- V3: https://claude-v3-intelligence.level27-preview.pages.dev/
- V4: https://claude-v4-ecosystem.level27-preview.pages.dev/
- Test page on each: add `/next/test` (layout at 5 widths and the interaction tests)

## Real-browser results (Chromium, on the previews)
| Branch | Layout, 360 to 1600 px | Interaction tests |
|---|---|---|
| V2 | 28 of 28 screens | 70 of 70 |
| V3 | 29 of 29 screens | 74 of 74 |
| V4 | 30 of 30 screens | 77 of 77 |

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

## Tests, expected against actual (V4 branch, which includes V2 and V3)
| Suite | Expected | Actual |
|---|---|---|
| Node app suites (19 files) | all pass | 185 of 185 |
| Database rules, Part A + B + rollbacks (stand-in) | all pass | 105 of 105 |
| Sync engine on the real SQL, with and without Part B | all pass | 29 of 29, 29 of 29 |
| Device linking on the stand-in database | all pass | 7 of 7 |
| Calendar connections table rules on the stand-in | all pass | 5 of 5 checks |
| Headless screen runner (jsdom) | all screen tests | 56 of 76; the 20 misses are page reloads and layout that jsdom can't do |
| Layout and interaction tests in a real browser | all pass | V2 70/70, V3 74/74, V4 77/77; every screen passes at 5 widths |

## Your checklist
Each step is free. None is needed for the live app to keep working. I've done everything up to these points.

**Previews (to review V2–V4 on a phone)**
1. ~~Cloudflare Pages project~~ **Done Jan 2.** Connected through the Cloudflare connector; previews are live (links above).
2. *(Optional, for V3's AI answers)* **Workers AI Worker** on your Cloudflare free plan: create the KV namespace, deploy `worker/ai`, then set `PREVIEW_AI_URL` in the Pages settings. Instructions: `worker/ai/README.md`. Don't add a payment method, so the free limit stays a hard stop.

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
