-- After the next 5-minute run: the call answered, with no timeout.
select id, status_code, timed_out, error_msg, created at time zone 'Africa/Cairo' as cairo from net._http_response order by id desc limit 3;
select jobid, jobname, schedule, active from cron.job order by jobid;
