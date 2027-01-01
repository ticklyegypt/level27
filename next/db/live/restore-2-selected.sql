-- Restore, step 2 of 2. Puts back only the records you picked in step 1. Run it only after you've said yes.
-- 1. It makes a fresh server backup first ('before-change'), so this restore can itself be undone.
-- 2. A record changed here after the backup is skipped, unless you also list it under v_replace_newer.
-- 3. It never deletes a record, and records that aren't picked are not touched.
-- 4. It checks the result. If anything is off, everything is undone (the fresh backup too) and it says STOPPED.
-- Set v_source to the backup_id that step 1 showed (so both steps use the same backup), and list the picks as 'col/id' exactly as step 1 shows them.
create temp table if not exists l27_restore (record text, action text, rev_now bigint);
truncate l27_restore;
do $body$
declare
  v_source text := 'newest';                       -- 'newest', a backup_id, or 'file'
  v_file jsonb := $file${}$file$::jsonb;           -- only if v_source is 'file': the whole backup file instead of {}
  v_pick text[] := array['PUT/PICKS'];             -- for example array['days/2027-01-01', 'tasks/abc123']
  v_replace_newer text[] := array[]::text[];       -- picks changed here after the backup that you still want replaced
  me uuid; made timestamptz; recs jsonb; fresh uuid; k text; e jsonb; c public.l27_docs%rowtype; n_before int; n_after int; n_bad int;
begin
  if 'PUT/PICKS' = any (v_pick) or cardinality(v_pick) = 0 then raise exception 'STOPPED: no records picked. Put the records to restore in v_pick.'; end if;
  if v_source = 'file' then me := (v_file->'l27_docs'->0->>'user_id')::uuid; made := (v_file->>'made_at')::timestamptz; recs := v_file->'l27_docs';
  else select user_id, created_at, payload into me, made, recs from public.l27_backups where (v_source = 'newest' and kind <> 'before-change') or backup_id::text = v_source order by created_at desc limit 1; end if;
  if me is null or made is null or recs is null then raise exception 'STOPPED: the backup could not be found or has no date.'; end if;
  select count(*) into n_before from public.l27_docs where user_id = me;
  fresh := public.l27_backup_make(me, 'before-change');
  insert into l27_restore values ('fresh backup ' || fresh, 'made first', null);
  foreach k in array v_pick loop
    select x into e from jsonb_array_elements(recs) x where x->>'col' || '/' || (x->>'id') = k and coalesce(x->>'deleted_at', '') = '' limit 1;
    if e is null then insert into l27_restore values (k, 'skipped: not in the backup', null); continue; end if;
    select * into c from public.l27_docs where user_id = me and col = e->>'col' and id = e->>'id';
    if found and c.data = e->'data' and c.deleted_at is null then insert into l27_restore values (k, 'skipped: already the same', c.rev); continue; end if;
    if found and c.updated_at > made and not (k = any (v_replace_newer)) then insert into l27_restore values (k, 'skipped: changed here after the backup', c.rev); continue; end if;
    insert into public.l27_docs as d (user_id, col, id, data) values (me, e->>'col', e->>'id', e->'data')
      on conflict (user_id, col, id) do update set data = excluded.data, deleted_at = null;
    select * into c from public.l27_docs where user_id = me and col = e->>'col' and id = e->>'id';
    insert into l27_restore values (k, 'restored', c.rev);
  end loop;
  -- Check: every restored record now matches the backup, nothing was removed, the fresh backup holds every record from before.
  select count(*) into n_bad from l27_restore r join jsonb_array_elements(recs) x on x->>'col' || '/' || (x->>'id') = r.record
    join public.l27_docs d on d.user_id = me and d.col = x->>'col' and d.id = x->>'id' where r.action = 'restored' and d.data is distinct from x->'data';
  select count(*) into n_after from public.l27_docs where user_id = me;
  if n_bad > 0 or n_after < n_before or (select row_count from public.l27_backups where backup_id = fresh) <> n_before then
    raise exception 'STOPPED: the check failed (% not matching, % records before, % after). Nothing was kept.', n_bad, n_before, n_after; end if;
end $body$;
select record, action, rev_now from l27_restore order by action = 'made first' desc, record;
