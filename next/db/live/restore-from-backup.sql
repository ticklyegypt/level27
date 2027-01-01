-- Only if a record was damaged. Paste the whole backup file between the two $backup$ marks, then Run.
-- It puts back each record from the backup whose content differs or is missing. It never deletes a record,
-- and records made after the backup are kept as they are. Run rollback.sql first if the damage came from Part A.
begin;
with b as (select $backup$PASTE THE BACKUP FILE HERE$backup$::jsonb as j),
src as (select (e->>'user_id')::uuid as user_id, e->>'col' as col, e->>'id' as id, e->'data' as data, (e->>'updated_at')::timestamptz as updated_at
        from b, jsonb_array_elements(b.j->'l27_docs') e),
put as (
  insert into public.l27_docs as d (user_id, col, id, data, updated_at)
  select user_id, col, id, data, updated_at from src
  on conflict (user_id, col, id) do update set data = excluded.data, updated_at = excluded.updated_at
  where d.data is distinct from excluded.data
  returning 1)
select (select count(*) from put) as records_put_back, (select count(*) from src) as records_in_backup;
commit;
select 'records now' as item, count(*) as value from public.l27_docs;
