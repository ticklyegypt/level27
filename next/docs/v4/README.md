# V4 Connected Ecosystem: foundations and prototypes

Branch: `claude/v4-ecosystem`; now also in `claude/v8-next`, built on the released V2 (Jan 2). Preview only (`/next/#/connect`); switched off in the
account. **No real service is connected**: no Google, no bank, no phone. Every connection shown is synthetic.

## What's built
| Part | File | State |
|---|---|---|
| Connector contract and types (Connection, SyncCursor, ExternalRecord, SyncRun, ImportBatch) | `js/connect/core.js` | Built, tested |
| Hub: connect, authorize, incremental sync with cursors, source tracking, de-duplication by external id, retry with backoff, per-connector failure, revoke, disconnect (keep or remove records), run history | `js/connect/core.js` | Built, tested |
| Feature flags: every connector off; the account build forces all off; Gmail can't be switched on | `flagsFor` | Built, tested |
| Synthetic read-only calendar: weekly repeats, all-day, cancelled, Cairo time, offline snapshot | `js/connect/synthetic.js` | Built, tested |
| Synthetic Health Connect: denied, granted, revoked | `js/connect/synthetic.js` | Built, tested (simulation only) |
| Financial Import Engine: pasted tables (from Excel) or CSV, your own column choice, spending / income / salary / refund / own transfer, V2 duplicate rules, balance check, preview, batch history, undo | `js/import/engine.js` | Built, tested |
| Connections Center screen | `js/screens/connect.js` | Built; headless tests pass; layout checked at 360 to 1600 px in Chrome on every push |
| Excel files (.xlsx) and text PDFs | `js/import/xlsx.js`, `js/import/pdf.js` (PDF reader bundled in `vendor/pdfjs`) | Built, tested on made-up files (7 and 4 tests). Not yet tried with a real statement of yours. |
| Encrypted backup to your own Google Drive (drive.file scope, checked by downloading again) | `js/backup/drive.js` | Code written, 8 tests against a stand-in; **not connected**: it needs a Google sign-in setup step from you. |
| Google Calendar connector (read-only, through your own gateway; Google's tokens never reach the page) | `js/connect/google-calendar.js`, `calendar/` | Code written, 10 tests against a stand-in; **not connected**: the gateway isn't deployed and it needs your Google setup step. |
| Real Google Calendar, Drive backup, Health Connect, Gmail | — | **Not connected.** Each needs your setup step and your yes. Gmail stays off. |

## Acceptance checks (spec)
| Check | Result |
|---|---|
| Synthetic 20-row statement: read, classified, balances add up, imported once, re-import adds nothing, undo removes exactly that batch | Pass |
| Calendar synced twice: no duplicates | Pass |
| Calendar change and cancellation picked up incrementally | Pass |
| Health Connect permission denied / granted / revoked | Pass (synthetic) |
| One connector failing doesn't stop another | Pass |
`node --test test/app/v4.test.mjs`: **22 of 22 pass**. Screen tests (headless): **2 of 2 pass**.

## How it fits
```mermaid
flowchart LR
  subgraph Phone or PC
    UI[Connections Center] --> HUB[Connector hub<br/>flags, cursors, dedup, retry]
    HUB --> REC[(Level 27 records)]
  end
  HUB -->|HTTPS, your session| GW[Gateway: Supabase Edge Function or Cloudflare Worker<br/>connect / authorize / sync / readChanges / disconnect / status]
  GW -->|tokens kept server-side, encrypted| G[Google Calendar read-only]
  GW --> D[Drive: drive.file only, for backups]
  A[Android companion app] -->|Health Connect: steps, sleep| HUB
  F[Pasted table or CSV] --> IMP[Import engine] --> REC
```
The gateway holds OAuth tokens so no secret reaches the page. It is not written yet; the connector contract above is what it will serve.

## Google Calendar (read-only), when you approve it
- Scope `calendar.events.readonly` only. Writing to the calendar would be a separate scope and a confirmation for every change.
- Google's page on unverified apps says an app made in **Personal mode** and used only by its owner doesn't show the unverified-app screen and doesn't need verification. That fits a one-person app; it needs your Google Cloud project, which is your step.
- Sync: incremental sync tokens, events kept by their Google id (so a second sync adds nothing), repeats expanded in Cairo time, cancelled events removed, last snapshot kept for offline.

## Backup to Drive or Cloudflare (design): see `backup.md`
## Android companion, Health Connect and watch: see `android.md`

## Gmail (feasibility only)
Reading mail needs Gmail read scopes, which Google treats as restricted; a public app would need a security assessment. A personal-mode app used only by you avoids that, but the narrowest useful form is still "read messages matching one search" (for example bank alerts), processed on the gateway and never copied in full. Not recommended yet: the statement import covers the same need without inbox access.

## Monthly cost
| Piece | Free allowance (checked Jan 1, 2027) | Expected use | Cost |
|---|---|---|---|
| Supabase Edge Functions (gateway) | 500,000 calls a month on the free plan | a few thousand | $0 |
| Cloudflare Worker (alternative gateway, or V3 AI) | 100,000 requests a day | under 100 a day | $0 |
| Cloudflare R2 (backup copies) | 10 GB-month storage, 1M writes, 10M reads, free egress | under 100 MB | $0 |
| Google Drive (backup copies) | your own Drive storage | under 100 MB | $0 |
| Google Calendar API | no charge for normal use | a few hundred calls a day | $0 |
| Android app | sideloaded APK, or Play Console | — | $0 sideloaded; Play Console has a one-time registration fee |

## Rollback
The branch is separate. If merged later, removing the `connect` entry in `main.js` hides the screen. Import batches can each be undone; connections disconnect with or without their records.
