-- Step 3. Read-only. Checks the live database is what Part A expects. Every ok should say true.
select 'postgres version 15 or newer' as item, current_setting('server_version') as found, current_setting('server_version_num')::int >= 150000 as ok
union all select 'l27_docs columns', (select string_agg(column_name||' '||data_type, ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='l27_docs'),
  (select string_agg(column_name||':'||data_type, ',' order by column_name) from information_schema.columns where table_schema='public' and table_name='l27_docs')
   = 'col:text,data:jsonb,id:text,updated_at:timestamp with time zone,user_id:uuid'
union all select 'l27_docs key', (select string_agg(a.attname, ',' order by array_position(c.conkey, a.attnum)) from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where c.conrelid='public.l27_docs'::regclass and c.contype='p'),
  (select string_agg(a.attname, ',' order by array_position(c.conkey, a.attnum)) from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where c.conrelid='public.l27_docs'::regclass and c.contype='p') = 'user_id,col,id'
union all select 'l27_docs link to accounts', (select string_agg(conname||' ('||case confdeltype when 'c' then 'cascade' when 'r' then 'restrict' when 'a' then 'no action' else confdeltype::text end||')', ', ') from pg_constraint where conrelid='public.l27_docs'::regclass and contype='f'),
  (select count(*) from pg_constraint where conrelid='public.l27_docs'::regclass and contype='f' and confrelid='auth.users'::regclass) = 1
union all select 'l27_docs row security on', (select relrowsecurity::text from pg_class where oid='public.l27_docs'::regclass), (select relrowsecurity from pg_class where oid='public.l27_docs'::regclass)
union all select 'l27_docs rules (own records only)', (select string_agg(cmd||': '||coalesce(qual,'')||coalesce(' / '||with_check,''), ' | ' order by cmd) from pg_policies where schemaname='public' and tablename='l27_docs'),
  (select count(*) from pg_policies where schemaname='public' and tablename='l27_docs') >= 1
   and not exists (select 1 from pg_policies where schemaname='public' and tablename='l27_docs' and coalesce(qual,'')||coalesce(with_check,'') not like '%auth.uid()%')
union all select 'triggers already on l27_docs', coalesce((select string_agg(tgname, ', ') from pg_trigger where tgrelid='public.l27_docs'::regclass and not tgisinternal), 'none'),
  not exists (select 1 from pg_trigger where tgrelid='public.l27_docs'::regclass and not tgisinternal)
union all select 'Part A names not used yet', coalesce((select string_agg(n, ', ') from (
    select table_name as n from information_schema.tables where table_schema='public' and table_name in ('l27_ops','l27_conflicts','l27_backups','l27_link_requests','l27_link_fails','l27_schema')
    union all select column_name from information_schema.columns where table_schema='public' and table_name='l27_docs' and column_name in ('rev','deleted_at','op_id','server_seq')
    union all select proname from pg_proc where pronamespace='public'::regnamespace and proname like 'l27\_%' and proname not like 'l27\_push%'
    union all select relname from pg_class where relnamespace='public'::regnamespace and relname='l27_docs_seq') x), 'none'),
  not exists (select 1 from information_schema.tables where table_schema='public' and table_name in ('l27_ops','l27_conflicts','l27_backups','l27_link_requests','l27_link_fails','l27_schema'))
   and not exists (select 1 from information_schema.columns where table_schema='public' and table_name='l27_docs' and column_name in ('rev','deleted_at','op_id','server_seq'))
   and not exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname like 'l27\_%' and proname not like 'l27\_push%')
   and not exists (select 1 from pg_class where relnamespace='public'::regnamespace and relname='l27_docs_seq')
union all select 'app roles present', (select string_agg(rolname, ', ' order by rolname) from pg_roles where rolname in ('anon','authenticated','service_role')),
  (select count(*) from pg_roles where rolname in ('anon','authenticated','service_role')) = 3
union all select 'pg_cron installed', coalesce((select extversion from pg_extension where extname='pg_cron'), 'no'), exists (select 1 from pg_extension where extname='pg_cron')
union all select 'scheduled jobs now', coalesce((select string_agg(jobname||' '||schedule, ', ' order by jobname) from cron.job), 'none'),
  not exists (select 1 from cron.job where jobname in ('l27-backup-nightly','l27-history-tidy'))
union all select 'records by kind', (select string_agg(col||' '||n, ', ' order by col) from (select col, count(*) n from public.l27_docs group by col) x),
  (select count(*) from public.l27_docs) = 12;
