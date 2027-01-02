-- Link snapshot (read-only). Run it before step 1 and again after step 3: every line must read the same both times,
-- except "backups", which goes up by exactly the number of accounts step 1 backed up (1 for you).
select 'records' as item, count(*)::text || ' · ' || left(encode(sha256(convert_to(coalesce(string_agg(user_id || '/' || col || '/' || id || '/' || updated_at::text || '/' || encode(sha256(convert_to(data::text, 'UTF8')), 'hex'), ',' order by user_id, col, id), ''), 'UTF8')), 'hex'), 16) as value from public.l27_docs
union all select 'accounts', count(*)::text || ' · ' || left(encode(sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')), 'hex'), 16) from auth.users
union all select 'access rules (public)', count(*)::text || ' · ' || left(encode(sha256(convert_to(coalesce(string_agg(tablename || '/' || policyname || '/' || cmd || '/' || coalesce(qual, '') || '/' || coalesce(with_check, ''), ',' order by tablename, policyname), ''), 'UTF8')), 'hex'), 16) from pg_policies where schemaname = 'public'
union all select 'scheduled jobs', string_agg(jobname || ' ' || schedule || case when active then ' on' else ' OFF' end, ', ' order by jobname) from cron.job
union all select 'backups', count(*)::text from public.l27_backups
union all select 'change log and conflicts', (select count(*) from public.l27_ops)::text || ' · ' || (select count(*) from public.l27_conflicts)::text
union all select 'reminder devices', count(*)::text from public.l27_push_subs;
