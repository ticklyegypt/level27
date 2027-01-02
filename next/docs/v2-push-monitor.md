# Reminder service update: watching the first 15 minutes, and when to roll back

## Roll back at once (redeploy live-before.ts, Verify JWT off) on any of these
- The deploy itself fails, or the function doesn't boot (an import or syntax error in the logs, or 500s with no log line from the code).
- A 5-minute run logs `error <message>` (the outer catch), or answers 500 instead of `{"ok":true,"users":...,"sent":...,"at":...}`.
- `read failed` or `claim failed` in the logs: the run can't read settings or can't record what it sent, so duplicates become possible.
- `push refused 401`, `push refused 403` or `push refused 400` for his device: the push service turned the message down.
  A 404 or 410 only means a device unsubscribed, and the code removes that one row, as before.
- More than one reminder with the same meaning in the sent log (the duplicate check below shows any two lines of the same kind for the same day).

## Not critical (note it and keep watching)
- `task read failed`: only task reminders stop; check-in, prayer, month, ice-box and payment reminders carry on. Report it.
- No reminder sent in the 15 minutes: normal unless one was due then.

## Read-only SQL, before the deploy and after 15 minutes
```sql
-- 1. The sent log can't hold the same reminder twice: its primary key is (user_id, key).
select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.l27_push_sent'::regclass and contype = 'p';
-- 2. Everything sent in the last 24 hours, in Cairo time. One line per reminder; the same kind and day must not appear twice.
select key, to_char(sent_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') as sent_cairo
  from public.l27_push_sent where sent_at > now() - interval '24 hours' order by sent_at;
-- 3. Once-a-day reminders sent more than once on the same Cairo day (should return no rows).
select split_part(key, ':', 1) as kind, (sent_at at time zone 'Africa/Cairo')::date as cairo_day, count(*)
  from public.l27_push_sent
  where sent_at > now() - interval '24 hours' and split_part(key, ':', 1) in ('check', 'review', 'month')
  group by 1, 2 having count(*) > 1;
-- 4. Devices still subscribed (should stay 1).
select count(*) as devices from public.l27_push_subs;
```
Then re-run `level27/link-migration/0-snapshot.sql`: records, accounts, access rules, scheduled jobs, change log and
reminder devices must read as before.
