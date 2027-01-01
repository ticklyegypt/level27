-- Check after each step of Part A. Read-only: the test saves run as you and as a signed-out visitor, inside a block
-- that is undone at its end, so nothing is left in the database. Every ok should say true. 'not added yet' is fine.
create temp table if not exists l27_check (n int, item text, found text, ok boolean);
truncate l27_check;
do $$
declare
  me uuid := (select user_id from public.l27_docs where col = 'settings' limit 1);
  has_rev boolean := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'l27_docs' and column_name = 'rev');
  has_put boolean := to_regproc('public.l27_put') is not null;
  has_trg boolean := exists (select 1 from pg_trigger where tgname = 'l27_docs_stamp');
  has_bk boolean := to_regproc('public.l27_backup_now') is not null;
  v_read int; v_rev1 text; v_rev2 text; v_del int; v_err text;
  p1 text; p2 text; p3 text; p4 text; p_data jsonb; p_conf int; bk_direct text; bk_now text;
  a_read int; a_write text; a_put text; a_bk text; v_schema text;
  op uuid := gen_random_uuid();
begin
  -- As you, the way V1 saves today.
  begin
    perform set_config('request.jwt.claim.sub', me::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_read from public.l27_docs;
    insert into public.l27_docs (user_id, col, id, data, updated_at) values (me, 'tasks', 'zz-check', '{"title": "check"}', now())
      on conflict (user_id, col, id) do update set data = excluded.data, updated_at = excluded.updated_at;
    select to_jsonb(d) ->> 'rev' into v_rev1 from public.l27_docs d where d.user_id = me and d.col = 'tasks' and d.id = 'zz-check';
    insert into public.l27_docs (user_id, col, id, data, updated_at) values (me, 'tasks', 'zz-check', '{"title": "check 2"}', now())
      on conflict (user_id, col, id) do update set data = excluded.data, updated_at = excluded.updated_at;
    select to_jsonb(d) ->> 'rev' into v_rev2 from public.l27_docs d where d.user_id = me and d.col = 'tasks' and d.id = 'zz-check';
    delete from public.l27_docs where user_id = me and col = 'tasks' and id = 'zz-check';
    get diagnostics v_del = row_count;
    if has_put then
      execute 'select status from public.l27_put($1, $2, $3, 0, gen_random_uuid())' into p1 using 'tasks', 'zz-put', '{"a": 0}'::jsonb;
      execute 'select status from public.l27_put($1, $2, $3, 1, $4)' into p2 using 'tasks', 'zz-put', '{"a": 1}'::jsonb, op;
      execute 'select status from public.l27_put($1, $2, $3, 1, gen_random_uuid())' into p3 using 'tasks', 'zz-put', '{"a": 2}'::jsonb;
      execute 'select status from public.l27_put($1, $2, $3, 1, $4)' into p4 using 'tasks', 'zz-put', '{"a": 1}'::jsonb, op;
      select data into p_data from public.l27_docs where user_id = me and col = 'tasks' and id = 'zz-put';
      execute 'select count(*) from public.l27_conflicts where id = $1' into p_conf using 'zz-put';
      begin
        execute 'insert into public.l27_backups (user_id, kind, row_count, fingerprint, payload) values ($1, $2, 0, $3, $4)' using me, 'manual', 'x', '[]'::jsonb;
        bk_direct := 'allowed';
      exception when insufficient_privilege then bk_direct := 'refused';
      end;
    end if;
    if has_bk then
      execute 'select case when public.l27_backup_now() is not null then ''made'' end' into bk_now;
    end if;
    raise exception 'l27-undo';
  exception when others then
    if sqlerrm <> 'l27-undo' then v_err := sqlerrm; end if;
  end;

  -- As a signed-out visitor.
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    execute 'set local role anon';
    select count(*) into a_read from public.l27_docs;
    begin
      insert into public.l27_docs (user_id, col, id, data) values (me, 'tasks', 'zz-anon', '{}');
      a_write := 'allowed';
    exception when others then a_write := 'refused';
    end;
    if has_put then
      begin execute 'select status from public.l27_put($1, $2, $3, 0, gen_random_uuid())' into a_put using 'tasks', 'zz-anon', '{}'::jsonb;
      exception when others then a_put := 'refused'; end;
    end if;
    if has_bk then
      begin execute 'select public.l27_backup_now()::text' into a_bk;
      exception when others then a_bk := 'refused'; end;
    end if;
    raise exception 'l27-undo';
  exception when others then
    if sqlerrm <> 'l27-undo' then v_err := coalesce(v_err || '; ', '') || sqlerrm; end if;
  end;

  insert into l27_check values
    (2, 'test run finished without an error', coalesce(v_err, 'no error'), v_err is null),
    (3, 'V1 reads your records', v_read::text, v_read = (select count(*) from public.l27_docs)),
    (4, 'V1 saves a new record', coalesce('version ' || v_rev1, 'saved'), v_rev1 is not null or not has_rev),
    (5, 'V1 saves a change', coalesce('version ' || v_rev2, 'saved'), not has_trg or v_rev2::int = v_rev1::int + 1),
    (6, 'V1 deletes a record', v_del || ' removed', v_del = 1),
    (7, 'signed out: sees no records', a_read::text, a_read = 0),
    (8, 'signed out: cannot save', a_write, a_write = 'refused'),
    (9, 'atomic save: new, change, stale, repeat', case when has_put then concat_ws(', ', p1, p2, p3, p4) else 'not added yet' end,
        case when has_put then p1 = 'ok' and p2 = 'ok' and p3 = 'conflict' and p4 = 'duplicate' end),
    (10, 'stale save kept, not overwritten', case when has_put then p_data::text || ', ' || p_conf || ' conflict kept' else 'not added yet' end,
        case when has_put then p_data = '{"a": 1}'::jsonb and p_conf = 1 end),
    (11, 'backups cannot be written from the app', coalesce(bk_direct, 'not added yet'), case when has_put then bk_direct = 'refused' end),
    (12, 'signed out: atomic save refused', coalesce(a_put, 'not added yet'), case when has_put then a_put = 'refused' end),
    (13, 'server backup on request', coalesce(bk_now, 'not added yet'), case when has_bk then bk_now = 'made' end),
    (14, 'signed out: backup refused', coalesce(a_bk, 'not added yet'), case when has_bk then a_bk = 'refused' end);

  if to_regclass('public.l27_schema') is not null then
    execute 'select string_agg(version, '' '') from public.l27_schema' into v_schema;
  end if;
  insert into l27_check select 15, 'parts in place', concat_ws(', ',
      case when has_rev then 'versions' end,
      case when exists (select 1 from pg_trigger where tgname = 'l27_docs_stamp') then 'stamp trigger' end,
      case when has_put then 'atomic save' end,
      case when to_regclass('public.l27_backups') is not null then 'backups table' end,
      case when has_bk then 'server backups' end,
      v_schema), null;
  insert into l27_check select 16, 'scheduled jobs',
    (select string_agg(jobname || ' ' || schedule, ', ' order by jobname) from cron.job),
    exists (select 1 from cron.job where jobname = 'l27-reminders');
end $$;
select item, found, ok from l27_check order by n;
