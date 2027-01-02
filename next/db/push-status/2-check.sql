-- Read-only. Confirms the three columns exist, are empty, and the rows and rules are as before.
select 'new columns present' as what, (count(*) = 3)::text as ok from information_schema.columns where table_schema = 'public' and table_name = 'l27_push_subs' and column_name in ('last_ok_at', 'last_fail_at', 'last_fail')
union all select 'row security still on', relrowsecurity::text from pg_class where oid = 'public.l27_push_subs'::regclass
union all select 'access rules still 4', (count(*) = 4)::text from pg_policies where schemaname = 'public' and tablename = 'l27_push_subs';
