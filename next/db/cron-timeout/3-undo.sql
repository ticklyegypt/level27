-- Undo: put back the Jan 2 command (5-second default timeout), only if the job holds the 15-second one.
begin;
do $do$
begin
  if (select command from cron.job where jobid = 1 and jobname = 'l27-reminders') is distinct from
     $new$select net.http_post(url := 'https://dzqomqvycernyvigxost.supabase.co/functions/v1/l27-push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tick"}'::jsonb, timeout_milliseconds := 15000)$new$
  then raise exception 'The reminder job is not as expected, so nothing was changed.'; end if;
  perform cron.alter_job(job_id := 1,
    command := $old$select net.http_post(url := 'https://dzqomqvycernyvigxost.supabase.co/functions/v1/l27-push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tick"}'::jsonb)$old$);
end $do$;
select jobid, jobname, active, command not like '%timeout_milliseconds%' as back_to_default from cron.job where jobid = 1;
commit;
