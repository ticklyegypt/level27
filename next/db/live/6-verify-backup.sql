-- Step 6. Paste the whole backup file between the two $backup$ marks, then Run.
-- Compares the newest server backup with your file, tests a restore on a private copy (never on your real records),
-- and checks the 2 new scheduled jobs, running each once inside a block that is undone. Nothing is kept.
create temp table if not exists l27_v (n int, item text, value text, ok boolean);
truncate l27_v;
do $body$
declare
  f jsonb := $backup$PASTE THE BACKUP FILE HERE$backup$::jsonb;
  b public.l27_backups%rowtype;
  me uuid;
  n_file int; n_same int; n_sha int; n_db int; n_db_same int;
  n_fixed int; n_rest_same int; n_rest int;
  j_night record; j_tidy record; j_rem record;
  r_night int; r_tidy int; bk_before int; bk_after int; docs_sha_before text; docs_sha_after text; v_err text;
begin
  select * into b from public.l27_backups where kind = 'manual' order by created_at desc limit 1;
  me := b.user_id;
  select count(*) into n_file from jsonb_array_elements(f->'l27_docs');
  select count(*) into n_db from public.l27_docs where user_id = me;

  -- 1. The server backup against your file, record by record: same content and same checksum.
  select count(*) filter (where x->'data' = e->'data'),
         count(*) filter (where encode(sha256(convert_to((x->'data')::text, 'UTF8')), 'hex') = e->>'sha256')
    into n_same, n_sha
  from jsonb_array_elements(b.payload) x
  join jsonb_array_elements(f->'l27_docs') e on e->>'col' = x->>'col' and e->>'id' = x->>'id';

  -- 2. The database against your file.
  select count(*) into n_db_same from jsonb_array_elements(f->'l27_docs') e
  join public.l27_docs d on d.user_id = (e->>'user_id')::uuid and d.col = e->>'col' and d.id = e->>'id' and d.data = e->'data';

  -- 3. Restore test on a private copy: copy the records, damage the copy (2 changed, 1 removed),
  --    restore the copy from the server backup, then compare the copy with your file.
  create temp table l27_copy on commit drop as select col, id, data from public.l27_docs where user_id = me;
  update l27_copy set data = '{"damaged": true}'::jsonb where ctid in (select ctid from l27_copy order by col, id limit 2);
  delete from l27_copy where ctid in (select ctid from l27_copy order by col desc, id desc limit 1);
  with src as (select x->>'col' col, x->>'id' id, x->'data' data from jsonb_array_elements(b.payload) x),
  upd as (update l27_copy c set data = s.data from src s where c.col = s.col and c.id = s.id and c.data is distinct from s.data returning 1),
  ins as (insert into l27_copy (col, id, data) select s.col, s.id, s.data from src s
          where not exists (select 1 from l27_copy c where c.col = s.col and c.id = s.id) returning 1)
  select (select count(*) from upd) + (select count(*) from ins) into n_fixed;
  select count(*) into n_rest from l27_copy;
  select count(*) into n_rest_same from l27_copy c join jsonb_array_elements(f->'l27_docs') e
    on e->>'col' = c.col and e->>'id' = c.id and encode(sha256(convert_to(c.data::text, 'UTF8')), 'hex') = e->>'sha256';
  drop table l27_copy;

  -- 4. The scheduled jobs as they are stored.
  select * into j_night from cron.job where jobname = 'l27-backup-nightly';
  select * into j_tidy from cron.job where jobname = 'l27-history-tidy';
  select * into j_rem from cron.job where jobname = 'l27-reminders';

  -- 5. Run both jobs once, then undo, so only the result is kept.
  select encode(sha256(convert_to(string_agg(col || id || data::text, ',' order by col, id), 'UTF8')), 'hex') into docs_sha_before from public.l27_docs;
  begin
    select count(*) into bk_before from public.l27_backups;
    r_night := public.l27_backup_nightly();
    select count(*) into bk_after from public.l27_backups;
    r_tidy := public.l27_history_tidy();
    select encode(sha256(convert_to(string_agg(col || id || data::text, ',' order by col, id), 'UTF8')), 'hex') into docs_sha_after from public.l27_docs;
    raise exception 'l27-undo';
  exception when others then
    if sqlerrm <> 'l27-undo' then v_err := sqlerrm; end if;
  end;

  insert into l27_v values
    (1, 'server backup checked', coalesce(to_char(b.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || ' Cairo, ' || b.row_count || ' records', 'none found'), b.backup_id is not null),
    (2, 'records in your file', n_file::text, n_file = b.row_count),
    (3, 'backup records identical to your file', n_same || ' of ' || n_file, n_same = n_file),
    (4, 'backup checksums match your file', n_sha || ' of ' || n_file, n_sha = n_file),
    (5, 'database identical to your file', n_db_same || ' of ' || n_file, n_db_same = n_file and n_db = n_file),
    (6, 'restore test: damaged records put back', n_fixed || ' of 3', n_fixed = 3),
    (7, 'restore test: copy matches your file', n_rest_same || ' of ' || n_file, n_rest_same = n_file and n_rest = n_file),
    (8, 'nightly backup job', coalesce(j_night.schedule || ' UTC, ' || j_night.command || case when j_night.active then ', on' else ', OFF' end, 'missing'),
        j_night.schedule = '30 0 * * *' and j_night.command = 'select public.l27_backup_nightly()' and j_night.active),
    (9, 'history tidy job', coalesce(j_tidy.schedule || ' UTC, ' || j_tidy.command || case when j_tidy.active then ', on' else ', OFF' end, 'missing'),
        j_tidy.schedule = '0 1 * * 6' and j_tidy.command = 'select public.l27_history_tidy()' and j_tidy.active),
    (10, 'reminders job unchanged', coalesce(j_rem.schedule || case when j_rem.active then ', on' else ', OFF' end, 'missing'), j_rem.active),
    (11, 'nightly backup test run', coalesce(v_err, r_night || ' account, ' || (bk_after - bk_before) || ' backups made (Friday adds the weekly one)'),
        v_err is null and r_night = 1 and bk_after - bk_before between 1 and 2),
    (12, 'history tidy test run', coalesce(v_err, r_tidy || ' accounts tidied, nothing old enough yet'), v_err is null and r_tidy = 0),
    (13, 'records untouched by both jobs', case when docs_sha_before = docs_sha_after then 'unchanged' else 'CHANGED' end, docs_sha_before = docs_sha_after),
    (14, 'server backup encrypted', 'no: stored in your database, only your account can read it and the app can never change it; the encrypted Google Drive copy is not built yet', null);
end $body$;
select item, value, ok from l27_v order by n;
