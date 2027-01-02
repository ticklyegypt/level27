-- Read-only. Run before and after the change: the numbers must match (only the new columns differ).
select 'reminder devices' as what, count(*)::text as value from public.l27_push_subs
union all select 'sent-reminder log', count(*)::text from public.l27_push_sent
union all select 'columns on l27_push_subs', string_agg(column_name, ', ' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'l27_push_subs'
union all select 'access rules on l27_push_subs', string_agg(policyname, ', ' order by policyname) from pg_policies where schemaname = 'public' and tablename = 'l27_push_subs';
-- Scheduled jobs (must be the same before and after: this change adds none).
select jobname, schedule from cron.job order by jobname;
