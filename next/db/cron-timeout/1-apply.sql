-- l27-reminders: give the 5-minute call a 15-second caller timeout (was the 5-second default).
-- Changes only the job's command, and only if it is exactly what it was on Jan 2. No data changes.
begin;
do $do$
begin
  if (select command from cron.job where jobid = 1 and jobname = 'l27-reminders') is distinct from
     $old$select net.http_post(url := 'https://dzqomqvycernyvigxost.supabase.co/functions/v1/l27-push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tick"}'::jsonb)$old$
  then raise exception 'The reminder job is not as expected, so nothing was changed.'; end if;
  perform cron.alter_job(job_id := 1,
    command := $new$select net.http_post(url := 'https://dzqomqvycernyvigxost.supabase.co/functions/v1/l27-push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tick"}'::jsonb, timeout_milliseconds := 15000)$new$);
end $do$;
select jobid, jobname, schedule, active, command like '%timeout_milliseconds := 15000)' as has_15s from cron.job where jobid = 1;
commit;
