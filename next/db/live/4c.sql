-- Step 4c. A10 to A13: version log, server backups, history tidy, nightly schedule.
-- One transaction: it all goes in, or none of it does. Your records and V1's access rules are checked at the end.
begin;
-- Guard: note every record and rule as it is now. If anything about them differs at the end, nothing is saved.
create temp table l27_pre on commit drop as
  select user_id, col, id, updated_at, encode(sha256(convert_to(data::text, 'UTF8')), 'hex') as sha from public.l27_docs;
create temp table l27_pre_rules on commit drop as
  select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'l27_docs') as rules,
         (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') as links;

-- A10. Database version log, so the app can check which parts are in place before it syncs.
create table if not exists public.l27_schema (
  version text primary key,
  applied_at timestamptz not null default now(),
  note text
);
alter table public.l27_schema enable row level security;
drop policy if exists "signed-in read schema" on public.l27_schema;
create policy "signed-in read schema" on public.l27_schema for select to authenticated using (true);
revoke insert, update, delete on public.l27_schema from anon, authenticated;
insert into public.l27_schema (version, note) values ('v2-part-a', 'Versions, change log, conflicts, backups, atomic save, nightly backups, history. Device linking comes later.')
  on conflict (version) do nothing;

-- A11. Backups made by the server from the real records: every night, plus one on request.
--      The nightly job keeps the last 30 daily and 12 weekly backups. Manual, before-change and history backups are never removed.
create or replace function public.l27_backup_make(p_user uuid, p_kind text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b uuid;
begin
  insert into public.l27_backups (user_id, kind, row_count, fingerprint, payload)
  select p_user, p_kind, count(*),
    encode(sha256(convert_to(coalesce(string_agg(d.col || '/' || d.id || '/' || encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex'), ',' order by d.col, d.id), ''), 'UTF8')), 'hex'),
    coalesce(jsonb_agg(jsonb_build_object('col', d.col, 'id', d.id, 'rev', d.rev, 'deleted_at', d.deleted_at, 'data', d.data) order by d.col, d.id), '[]'::jsonb)
  from public.l27_docs d where d.user_id = p_user
  returning backup_id into b;
  return b;
end $$;
revoke all on function public.l27_backup_make(uuid, text) from public, anon, authenticated;

create or replace function public.l27_backup_now(p_kind text default 'manual')
returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_kind not in ('manual', 'before-change') then raise exception 'bad request' using errcode = '22023'; end if;
  return public.l27_backup_make(auth.uid(), p_kind);
end $$;
revoke all on function public.l27_backup_now(text) from public, anon;
grant execute on function public.l27_backup_now(text) to authenticated;

create or replace function public.l27_backup_nightly()
returns int
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  n int := 0;
begin
  for u in select distinct user_id from public.l27_docs loop
    perform public.l27_backup_make(u, 'daily');
    if extract(isodow from (now() at time zone 'Africa/Cairo')) = 5 then
      perform public.l27_backup_make(u, 'weekly');
    end if;
    n := n + 1;
  end loop;
  delete from public.l27_backups b using (
    select backup_id, row_number() over (partition by user_id, kind order by created_at desc) as k, kind
    from public.l27_backups where kind in ('daily', 'weekly')
  ) o
  where b.backup_id = o.backup_id and ((o.kind = 'daily' and o.k > 30) or (o.kind = 'weekly' and o.k > 12));
  return n;
end $$;
revoke all on function public.l27_backup_nightly() from public, anon, authenticated;

-- A12. History kept as you decided: the change log for 180 days, sorted conflicts for a year after they were sorted.
--      Before anything is removed, it's saved in a 'history' backup you can read and export. Records and unsorted
--      conflicts are never removed.
create or replace function public.l27_history_tidy()
returns int
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  n int := 0;
begin
  for u in
    select user_id from public.l27_ops where applied_at < now() - interval '180 days'
    union
    select user_id from public.l27_conflicts where resolved_at < now() - interval '1 year'
  loop
    insert into public.l27_backups (user_id, kind, row_count, fingerprint, payload)
    select u, 'history', jsonb_array_length(h.ops) + jsonb_array_length(h.conflicts),
      encode(sha256(convert_to(h.ops::text || h.conflicts::text, 'UTF8')), 'hex'),
      jsonb_build_object('ops', h.ops, 'conflicts', h.conflicts)
    from (select
      coalesce((select jsonb_agg(to_jsonb(o) order by o.applied_at) from public.l27_ops o
                where o.user_id = u and o.applied_at < now() - interval '180 days'), '[]'::jsonb) as ops,
      coalesce((select jsonb_agg(to_jsonb(c) order by c.resolved_at) from public.l27_conflicts c
                where c.user_id = u and c.resolved_at < now() - interval '1 year'), '[]'::jsonb) as conflicts) h;
    delete from public.l27_ops o where o.user_id = u and o.applied_at < now() - interval '180 days';
    delete from public.l27_conflicts c where c.user_id = u and c.resolved_at is not null and c.resolved_at < now() - interval '1 year';
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.l27_history_tidy() from public, anon, authenticated;

-- A13. The schedule: backups at 02:30 Cairo time every night, history tidy on Saturdays at 03:00.
--      Needs the pg_cron extension, which your reminders already use. Skipped where it isn't installed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('l27-backup-nightly', '30 0 * * *', 'select public.l27_backup_nightly()');
    perform cron.schedule('l27-history-tidy', '0 1 * * 6', 'select public.l27_history_tidy()');
  end if;
end $$;

do $$
begin
  if (select count(*) from public.l27_docs) <> (select count(*) from l27_pre)
     or exists (select 1 from l27_pre p left join public.l27_docs d using (user_id, col, id)
                where d.id is null or d.updated_at <> p.updated_at
                   or encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex') <> p.sha)
     or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'l27_docs') <> (select rules from l27_pre_rules)
     or (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') <> (select links from l27_pre_rules)
  then
    raise exception 'STOPPED: a record or an access rule would have changed, so nothing was saved';
  end if;
end $$;
commit;
select case when to_regproc('public.l27_backup_now') is not null then 'Step 4c saved' else 'Step 4c NOT saved: nothing changed' end as result, (select count(*) from public.l27_docs) as records;
