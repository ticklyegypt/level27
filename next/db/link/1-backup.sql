-- Link step 1 of 4. A fresh server backup (kind 'before-change', never removed), checked against the database.
-- Reads your records and writes one backup row. Nothing else changes.
select public.l27_backup_make(u.user_id, 'before-change') as backup_id
  from (select distinct user_id from public.l27_docs) u;
with b as (select * from public.l27_backups where kind = 'before-change' order by created_at desc limit 1),
e as (select x from b, jsonb_array_elements(b.payload) x),
same as (select count(*) n from e join public.l27_docs d on d.user_id = (select user_id from b) and d.col = e.x->>'col' and d.id = e.x->>'id' and d.data = e.x->'data'),
fp as (select encode(sha256(convert_to(coalesce(string_agg(d.col || '/' || d.id || '/' || encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex'), ',' order by d.col, d.id), ''), 'UTF8')), 'hex') f
       from public.l27_docs d where d.user_id = (select user_id from b))
select 'backup made at' as item, (select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || ' Cairo' from b) as value, (select count(*) from b) = 1 as ok
union all select 'records in the backup', (select row_count::text from b), (select row_count from b) = (select count(*) from public.l27_docs where user_id = (select user_id from b))
union all select 'records identical to the database', (select n::text from same), (select n from same) = (select row_count from b)
union all select 'fingerprint matches the database', (select left(fingerprint, 12) || '…' from b), (select fingerprint from b) = (select f from fp);
