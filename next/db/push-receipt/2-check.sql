select 'new columns present' as what, (count(*) = 5)::text as ok from information_schema.columns where table_schema = 'public' and table_name = 'l27_push_subs' and column_name in ('last_rid', 'last_rid_at', 'rid_state', 'last_seen_at', 'last_opened_at')
union all select 'row security still on', relrowsecurity::text from pg_class where oid = 'public.l27_push_subs'::regclass
union all select 'access rules still 4', (count(*) = 4)::text from pg_policies where schemaname = 'public' and tablename = 'l27_push_subs'
union all select 'scheduled jobs unchanged (compare with 0-snapshot)', (select count(*)::text from cron.job);
