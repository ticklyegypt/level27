-- Step 7. Paste the whole OPENED backup file between the two $backup$ marks, then Run. Read-only.
-- Checks the file you locked and opened again: each record against its own checksum, against the 5:23 PM server
-- backup, and a restore from it into an empty private copy. Your real records are not touched.
create temp table if not exists l27_v7 (n int, item text, value text, ok boolean);
truncate l27_v7;
do $body$
declare
  f jsonb := $backup$PASTE THE OPENED BACKUP FILE HERE$backup$::jsonb;
  b public.l27_backups%rowtype;
  n_file int; n_own int; n_bk int; n_rest int; n_rest_same int;
begin
  select * into b from public.l27_backups where kind = 'manual' order by created_at asc limit 1;
  select count(*) into n_file from jsonb_array_elements(f->'l27_docs');
  select count(*) into n_own from jsonb_array_elements(f->'l27_docs') e
    where encode(sha256(convert_to((e->'data')::text, 'UTF8')), 'hex') = e->>'sha256';
  select count(*) into n_bk from jsonb_array_elements(f->'l27_docs') e
    join jsonb_array_elements(b.payload) x on x->>'col' = e->>'col' and x->>'id' = e->>'id' and x->'data' = e->'data';
  create temp table l27_copy7 (col text, id text, data jsonb) on commit drop;
  insert into l27_copy7 select e->>'col', e->>'id', e->'data' from jsonb_array_elements(f->'l27_docs') e;
  select count(*) into n_rest from l27_copy7;
  select count(*) into n_rest_same from l27_copy7 c join jsonb_array_elements(b.payload) x on x->>'col' = c.col and x->>'id' = c.id and x->'data' = c.data;
  drop table l27_copy7;
  insert into l27_v7 values
    (1, 'records in the opened file', n_file::text, n_file = 12),
    (2, 'each record matches its own checksum', n_own || ' of ' || n_file, n_own = n_file),
    (3, 'identical to the 5:23 PM server backup', n_bk || ' of ' || b.row_count, n_bk = b.row_count and n_file = b.row_count),
    (4, 'restored into a private copy', n_rest || ' records', n_rest = n_file),
    (5, 'restored copy identical to the server backup', n_rest_same || ' of ' || b.row_count, n_rest_same = b.row_count);
end $body$;
select item, value, ok from l27_v7 order by n;
