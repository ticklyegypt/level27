-- Restore, step 1 of 2. Read-only: this changes nothing.
-- It compares a backup with your records, one by one, so you can pick which ones to put back.
-- Source: leave 'newest' to use the newest server backup (not counting the copies made just before a restore), put a backup_id from l27_backups to use that one,
-- or put 'file' and replace the {} between the two $file$ marks with your whole backup file from Step 1.
with opt as (select 'newest'::text as source, $file${}$file$::jsonb as file),
srv as (
  select b.user_id, b.created_at as made_at, b.payload as recs, 'server backup ' || b.backup_id || ', ' || b.kind as label
  from public.l27_backups b, opt
  where opt.source <> 'file' and ((opt.source = 'newest' and b.kind <> 'before-change') or b.backup_id::text = opt.source)
  order by b.created_at desc limit 1),
fil as (
  select (opt.file->'l27_docs'->0->>'user_id')::uuid as user_id, (opt.file->>'made_at')::timestamptz as made_at, opt.file->'l27_docs' as recs, 'backup file' as label
  from opt where opt.source = 'file'),
src as (select * from srv union all select * from fil),
bk as (select e->>'col' as col, e->>'id' as id, e->'data' as data from src, jsonb_array_elements(src.recs) e where coalesce(e->>'deleted_at', '') = ''),
cur as (select d.col, d.id, d.data, d.rev, d.updated_at, d.deleted_at from public.l27_docs d where d.user_id = (select user_id from src)),
cmp as (
  select coalesce(b.col, c.col) as col, coalesce(b.id, c.id) as id, b.data as bdata, c.data as cdata, c.rev, c.updated_at, c.deleted_at
  from bk b full join cur c on c.col = b.col and c.id = b.id),
res as (
  select col, id,
    case when bdata is null then '5 only here, kept'
         when cdata is null or deleted_at is not null then '1 missing here'
         when cdata = bdata then '6 same'
         when updated_at > (select made_at from src) then '4 changed here after the backup'
         else '2 different, changed here before the backup' end as status,
    (select string_agg(k, ', ' order by k) from (select jsonb_object_keys(coalesce(bdata, '{}'::jsonb)) as k union select jsonb_object_keys(coalesce(cdata, '{}'::jsonb))) ks
       where bdata is not null and cdata is not null and (bdata -> k) is distinct from (cdata -> k)) as fields_that_differ,
    rev as rev_here,
    to_char(updated_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') as changed_here_cairo
  from cmp)
select col || '/' || id as record, substr(status, 3) as what, fields_that_differ, rev_here, changed_here_cairo,
  (select label || ', made ' || to_char(made_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || ' Cairo' from src) as compared_with
from res
order by res.status, col, id;
