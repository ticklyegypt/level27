# V8 architecture: one connected Level 27 (design only, Jan 2, 2027)

V8 is not new features. It brings what V3 to V7 built on branches into the one signed-in app, connected to the real
services you approve, behind switches you control, and only after each part passes its gate on your own devices.
No code for V8 touches your account until V2 is live and each gate below is met. This file is the plan.

## Principles
- One app, one account, one data store (`l27_docs` through `l27_put`). No second database, no second sign-in.
- Every version arrives switched off, behind a flag in settings, and can be switched off again without losing data.
- Built-in rules first. AI (V3) only rewords, and only when you allow it. Anything resting on imported bank rows never leaves the device.
- Nothing speaks, pays, sends or changes a record without your confirmation. Undo stays for every change an automation or suggestion makes.
- Manual entry stays for everything a connection can fill in (steps, sleep, calendar, money).

## Layers
| Layer | Comes from | In V8 |
|---|---|---|
| Records and sync | V2 | Unchanged: `l27_docs`, conflicts kept for review, offline outbox, server backups |
| Reminders and devices | V2 release | `l27-push` with V2 settings, device linking (`l27-link` + `v2-link` tables), sign out others |
| Answers | V3 | Built-in engine; Workers AI through your sign-in token (Worker checks signature, expiry and your user id); interchangeable providers (Workers AI default, local Ollama later) per `next/docs/v8-intelligence-providers.md` |
| Connections | V4 | Calendar read-only (`l27-calendar`), locked Drive backups (`drive.file`), statement import, Health Connect companion |
| Automations | V5 | Approval queue, undo, pause and emergency stop; moving tasks always asks |
| What-ifs | V6 | Read-only simulations; a what-if can only hand a draft to the V5 builder |
| Fit it to me | V7 | Proposals from your own records; applied on confirm; undo only while values are as set |

## Switches (settings.features), built Jan 2 evening
`ask` (V3), `connections` (V4), `agent` (V5), `whatIf` (V6), `adapt` (V7), in `js/core/features.js`, with a
Features sheet in You. Switching one off hides its screen and its entry button and stops its runs; its records stay
and come back when it is on. In the demo they start on so each part can be tried on sample data. In the account every
switch is off and can't be changed until the release config opens that part's gate (`features: { ask: true }` in
config.js) after its checks pass on your devices. Today's config opens none, and a test fails the build if it does.
Sub-switches inside a part (Workers AI for `ask`; calendar, Drive backups and Health file for `connections`) stay
with that part's own settings.

## Server pieces and their state today
| Piece | State | Before V8 can use it |
|---|---|---|
| `l27-push` | live, v4 (Jan 2: V2 settings, task rules, retry when no device took a reminder, delivery times) | the receipt change on claude/push-receipt waits for your yes |
| `l27-link` | deployed Jan 2, unused | `v2-link` tables (waiting for your yes), then linkV2 after a phone test |
| `level27-ai` Worker | live for previews only | add the live origin, `SUPABASE_URL` and your user id (`ALLOWED_USER_ID`); your yes |
| `l27-calendar` | written, not deployed | Google Cloud project in Personal mode, secrets, `l27_connections` table; your yes at each step |
| Drive backups | client written, not connected | same Google project, `drive.file` only |
| Android companion | source only, never compiled | a build on a machine with the Android SDK, then your phone |

## Gates (each must pass before its flag can be offered in the account)
| Gate | V3 | V4 | V5 | V6 | V7 |
|---|---|---|---|---|---|
| Rule checks on made-up data | 61 pass | 22 pass | 20 pass | 14 pass | 6 pass |
| V5 + V6 + V7 together | — | — | 5 pass | 5 pass | 5 pass |
| Real browser, every screen at 5 widths | pass | pass | pass | pass | pass |
| Can be switched off, records kept (You > Features) | pass | pass | pass | pass | pass |
| V2 live in the account | yes (Jan 2) | yes | yes | yes | yes |
| Tried on your phone for a week | no | no | no | no | no |
| Tried on a copy of your real records, on your device only | not yet (private trial ready) | not yet | not yet | not yet | not yet |
| Connection verified on your devices | — | no | — | — | — |

## Private trial (built Jan 2 evening)
For the gate "tried on a copy of your real records, on your device only": open the preview with `?trial=1`, pick the
backup file from You > Back up your account, and V3 to V7 run on that copy in this browser only. It has its own
storage (`l27v2-trial`), never mixes with the demo's sample data, never signs in or syncs, never uses the cloud AI,
and the page refuses any request to another site. A banner stays on every screen, and Delete this copy removes it.
Nothing of it reaches your account. Using it needs your own backup file, so it's your choice when to try it.

## Order proposed
1. V2 release: done Jan 2 (V2.1, notification recovery). Now a week of use.
2. V3 in the account, built-in answers only; then the AI service through your sign-in, after the Worker change.
3. V4 statement import (already in V2's Money) and Calendar read-only; Drive backups; Health Connect only if Mi Fitness writes to it.
4. V5 automations, reminders and briefings only at first; task changes later.
5. V6 what-ifs (read-only, lowest risk).
6. V7 suggestions, after two weeks of real records, so its patterns have data.

## Rollback
Each step is its own merge behind its own flag: switch the flag off first, then revert the merge if needed. Database
changes are additive, each with its own tested rollback script and a fresh server backup before it runs.

## Cost
All pieces stay on free allowances: Supabase free plan, Cloudflare Workers free plan with the Worker's own 6,000-Neuron
daily cap, Google APIs at no charge for one person, sideloaded Android app.
