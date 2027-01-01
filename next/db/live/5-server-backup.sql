-- Step 5. Makes the first real server backup (kind 'manual', never removed) and checks it against the database.
select public.l27_backup_make((select user_id from public.l27_docs where col = 'settings' limit 1), 'manual') as backup_id;
with b as (select * from public.l27_backups where kind = 'manual' order by created_at desc limit 1),
e as (select x from b, jsonb_array_elements(b.payload) x),
same as (select count(*) n from e join public.l27_docs d on d.user_id = (select user_id from b) and d.col = e.x->>'col' and d.id = e.x->>'id' and d.data = e.x->'data'),
fp as (select encode(sha256(convert_to(coalesce(string_agg(d.col || '/' || d.id || '/' || encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex'), ',' order by d.col, d.id), ''), 'UTF8')), 'hex') f
       from public.l27_docs d where d.user_id = (select user_id from b))
select 'server backup made at' as item, (select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || ' Cairo' from b) as value, (select count(*) from b) = 1 as ok
union all select 'records in the server backup', (select row_count::text from b), (select row_count from b) = (select count(*) from public.l27_docs)
union all select 'records identical to the database', (select n::text from same), (select n from same) = (select count(*) from public.l27_docs)
union all select 'backup fingerprint matches the database', (select left(fingerprint, 12) || '…' from b), (select fingerprint from b) = (select f from fp)
union all select 'server backups stored', (select count(*)::text from public.l27_backups), (select count(*) from public.l27_backups) >= 1
union all select 'database version log', (select string_agg(version, ', ') from public.l27_schema), exists (select 1 from public.l27_schema where version = 'v2-part-a');
