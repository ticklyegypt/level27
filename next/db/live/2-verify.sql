-- Step 2. Read-only. Paste the whole backup file between the two $backup$ marks, then Run.
-- It compares the backup with the database record by record, by content. Every line should say true.
with b as (select $backup$PASTE THE BACKUP FILE HERE$backup$::jsonb as j),
docs as (select e from b, jsonb_array_elements(b.j->'l27_docs') e)
select 'records in the database' as item, (select count(*) from public.l27_docs)::text as value, null::boolean as ok
union all select 'records in the backup', (select count(*) from docs)::text, (select count(*) from docs) = (select count(*) from public.l27_docs)
union all select 'records identical in content', (select count(*) from docs join public.l27_docs d
    on d.user_id = (docs.e->>'user_id')::uuid and d.col = docs.e->>'col' and d.id = docs.e->>'id' and d.data = docs.e->'data')::text,
  (select count(*) from docs join public.l27_docs d
    on d.user_id = (docs.e->>'user_id')::uuid and d.col = docs.e->>'col' and d.id = docs.e->>'id' and d.data = docs.e->'data') = (select count(*) from public.l27_docs)
union all select 'record fingerprints match', (select count(*) from docs join public.l27_docs d
    on d.col = docs.e->>'col' and d.id = docs.e->>'id' and encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex') = docs.e->>'sha256')::text,
  (select count(*) from docs join public.l27_docs d
    on d.col = docs.e->>'col' and d.id = docs.e->>'id' and encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex') = docs.e->>'sha256') = (select count(*) from public.l27_docs)
union all select 'reminder devices in the backup', (select jsonb_array_length(j->'l27_push_subs') from b)::text,
  (select jsonb_array_length(j->'l27_push_subs') from b) = (select count(*) from public.l27_push_subs)
union all select 'sent-reminder log in the backup', (select jsonb_array_length(j->'l27_push_sent') from b)::text,
  (select jsonb_array_length(j->'l27_push_sent') from b) <= (select count(*) from public.l27_push_sent);
