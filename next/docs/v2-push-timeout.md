# The 14:45 caller timeout (Jan 2): what it can and cannot do

## What happens in a run (push/index.ts, tick)
1. Read devices and records.
2. For each reminder due now: INSERT its key into l27_push_sent first (primary key user_id + key). Only if that insert
   succeeds is the reminder sent. A second insert of the same key fails with 23505 and that reminder is skipped.
3. A reminder counts as due for 15 minutes after its time, so each of the next two 5-minute runs can still catch it.

Nothing retries a run: pg_cron starts one call every 5 minutes, and pg_net does not resend a call that timed out. The
only "retry" is the next scheduled run.

## Duplicates: not possible
Whatever the timing (a late finish of the 14:45 run overlapping the 14:50 run, or any later run), a reminder goes out only
after its key was inserted, and the key can be inserted once. Tested offline (pre-deploy test 4, and push-core test 10).
The live duplicate query after the watch returned no rows.

## Missed reminders: one narrow case
- If a run stops before it claims anything: no loss. The reminder is still due at the next run (15-minute window).
  That is what happened at 14:45 to 14:50: Asr was sent once, at 14:50.
- If a run stops AFTER claiming a key and BEFORE sending it: that reminder is lost, because later runs see the key as
  already claimed. This only matters if the runtime stops a function when its caller gives up. Nothing so far shows
  that it does; the 14:45 logs had no error, but I can't tell from here whether that run finished.

## What to read (read-only)
```sql
-- A. The 14:45 call as pg_net saw it (kept about 6 hours).
select id, status_code, timed_out, error_msg, created from net._http_response
 where created between '2027-01-02 12:40:00+00' and '2027-01-02 13:05:00+00' order by created;
-- B. The job and how it calls the function (look for timeout_milliseconds in the command).
select jobid, jobname, schedule, command from cron.job where jobname = 'l27-reminders';
select start_time, end_time, status, return_message from cron.job_run_details
 where jobid = (select jobid from cron.job where jobname = 'l27-reminders')
   and start_time between '2027-01-02 12:40:00+00' and '2027-01-02 13:05:00+00' order by start_time;
-- C. Anything claimed by the 14:45 run (expect none; a row here with no push at 14:45 would be a lost reminder).
select key, sent_at at time zone 'Africa/Cairo' as cairo from public.l27_push_sent
 where sent_at between '2027-01-02 12:44:00+00' and '2027-01-02 12:49:59+00';
```
Also the Edge Function invocation log for l27-push at 12:45 UTC: if it shows a POST with a status and an execution
time, the run finished after the caller left; if there is no invocation line, it was cut off.

## Proposed fix (production SQL, waits for the user's yes)
Give the job's call a longer caller timeout, so a cold start (about 1.1 s boot plus the run) never meets it:
`timeout_milliseconds := 15000` in the `net.http_post(...)` call of `l27-reminders`, changed with `cron.alter_job`.
The exact statement is written once query B shows the current command, so only that one argument changes.
Undo: the same `cron.alter_job` with the old command. No data changes either way.

Not proposed now: making the function answer at once and run in the background (EdgeRuntime.waitUntil). It also closes
the narrow case above, but it is a new deploy of l27-push; the timeout change is smaller and enough unless query A or the
invocation log shows runs being cut off.

## Results (read by the coordinator, Jan 2 15:02 Cairo)
- pg_net: the 12:45 UTC call timed out at 5000 ms; every other call 12:40 to 13:00 answered 200.
- Function log: the 12:45 request booted (1138 ms) and was shut down at 12:46:18 with reason EarlyDrop, 84 ms of CPU,
  and never logged a POST line. So the runtime does drop a run when its caller leaves.
- Nothing was claimed in that window, so nothing was lost; Asr went at 14:50 Cairo, once.
- Conclusion: the narrow missed case is real in principle (claimed, then dropped before sending). The cause is the
  5-second caller timeout meeting a cold start. Fix: the 15-second timeout (cron-timeout/1-apply.sql), tested on a
  stand-in job table: applies, refuses to run twice, undo restores all 3 jobs byte for byte (cron-timeout/test-2027-01-02.txt).
- Later, optional, a deploy: answer the call at once and finish the run in the background (EdgeRuntime.waitUntil),
  so a dropped caller can never cut a run between claiming and sending.
