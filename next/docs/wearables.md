# Watch and health data: how it comes in

Level 27 V2 keeps manual entry as the main way in: sleep, steps and resting heart rate, once a morning, in Body > Watch entry.

## What works now

- **Manual entry**, unchanged from before.
- **File import** (Body > Recovery > Import watch data from a file). A spreadsheet file (CSV) with one row a day:
  - `date` in year-month-day form (2026-12-20 or 2026/12/20). Other date forms are skipped, so a day and a month are never mixed up.
  - Any of `steps`, `sleep hours` (or `sleep minutes`), `resting hr` (also `resting heart rate` or `rhr`).
  - Commas or semicolons between cells. Numbers like "6,500" are read as 6500.
  - Rows with values out of range (sleep over 16 hours, steps over 100,000, resting heart rate outside 30 to 200) are skipped and listed.
  - Nothing is saved until you press Import. Days you already entered are kept unless you tick "Replace entries that differ".
  - Sleep goes on the date in the file (the morning you woke up). Imported numbers earn no XP.

## How it's built

`js/import/health.js` holds a list of adapters. Each adapter has one job: turn a file into rows of `{ date, steps, sleep, rhr }`. The screen, the preview and the "keep what you entered" rule are shared by every adapter, so a new source only needs a new adapter.

## Not built yet, on purpose

| Source | Why not yet |
|---|---|
| Mi Fitness export files | No real export has been checked, so its format is unknown. It gets an adapter once a real file is checked. |
| Health Connect on Android | A web app can't read Health Connect. This needs a small Android app (planned for a later version). |
| Direct Redmi Watch sync | There is no official way for a web app to read the watch. No unofficial method or scraping is used. |

Nothing in the app claims a direct integration with any watch or service.
