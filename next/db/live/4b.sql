-- Step 4b. A3 to A7: change log, conflicts, protected backups table, the one atomic save, fingerprints.
-- One transaction: it all goes in, or none of it does. Your records and V1's access rules are checked at the end.
begin;
-- Guard: note every record and rule as it is now. If anything about them differs at the end, nothing is saved.
create temp table l27_pre on commit drop as
  select user_id, col, id, updated_at, encode(sha256(convert_to(data::text, 'UTF8')), 'hex') as sha from public.l27_docs;
create temp table l27_pre_rules on commit drop as
  select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'l27_docs') as rules,
         (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') as links;

-- A3. Every applied change is logged once by its operation id, so a change sent twice is applied once.
create table if not exists public.l27_ops (
  user_id uuid not null default auth.uid(),
  op_id uuid not null,
  col text not null,
  id text not null,
  rev bigint not null,
  applied_at timestamptz not null default now(),
  primary key (user_id, op_id)
);
alter table public.l27_ops enable row level security;
drop policy if exists "own ops read" on public.l27_ops;
create policy "own ops read" on public.l27_ops for select using (auth.uid() = user_id);
drop policy if exists "own ops add" on public.l27_ops;
create policy "own ops add" on public.l27_ops for insert with check (auth.uid() = user_id);

-- A4. Conflicts are kept on the server for your review, with both versions. l27_put writes them, once per operation.
create table if not exists public.l27_conflicts (
  user_id uuid not null default auth.uid(),
  conflict_id uuid primary key default gen_random_uuid(),
  col text not null,
  id text not null,
  device_data jsonb,
  device_base_rev bigint not null,
  server_data jsonb,
  server_rev bigint,
  created_at timestamptz not null default now(),
  op_id uuid,
  resolved_at timestamptz,
  resolution text check (resolution in ('device', 'server', 'merged')),
  unique (user_id, op_id)
);
alter table public.l27_conflicts enable row level security;
drop policy if exists "own conflicts read" on public.l27_conflicts;
create policy "own conflicts read" on public.l27_conflicts for select using (auth.uid() = user_id);
drop policy if exists "own conflicts add" on public.l27_conflicts;
create policy "own conflicts add" on public.l27_conflicts for insert with check (auth.uid() = user_id);
drop policy if exists "own conflicts resolve" on public.l27_conflicts;
create policy "own conflicts resolve" on public.l27_conflicts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A5. Backups that can't be changed or deleted from the app, and aren't deleted with the account (no cascade link).
--     Only the server makes them, from the real records (A11), so a backup can't be faked from a device.
create table if not exists public.l27_backups (
  user_id uuid not null,
  backup_id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('daily', 'weekly', 'manual', 'before-change', 'history')),
  created_at timestamptz not null default now(),
  row_count int not null,
  fingerprint text not null,
  payload jsonb not null
);
create index if not exists l27_backups_user_kind on public.l27_backups (user_id, kind, created_at desc);
alter table public.l27_backups enable row level security;
drop policy if exists "own backups read" on public.l27_backups;
create policy "own backups read" on public.l27_backups for select using (auth.uid() = user_id);
drop policy if exists "own backups add" on public.l27_backups;
revoke insert, update, delete on public.l27_backups from anon, authenticated;
-- No add, change or delete rule for devices: a saved backup can only be read.

-- A6. One atomic save. It checks the version, applies the change once, and reports a conflict instead of overwriting.
create or replace function public.l27_put(p_col text, p_id text, p_data jsonb, p_base_rev bigint, p_op uuid, p_delete boolean default false)
returns table (status text, rev bigint, data jsonb, deleted_at timestamptz)
language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  cur public.l27_docs%rowtype;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if exists (select 1 from public.l27_ops o where o.user_id = uid and o.op_id = p_op) then
    return query select 'duplicate'::text, d.rev, d.data, d.deleted_at from public.l27_docs d
      where d.user_id = uid and d.col = p_col and d.id = p_id;
    return;
  end if;
  select * into cur from public.l27_docs d where d.user_id = uid and d.col = p_col and d.id = p_id for update;
  if not found then
    if p_base_rev <> 0 then
      insert into public.l27_conflicts (user_id, col, id, device_data, device_base_rev, server_data, server_rev, op_id)
        values (uid, p_col, p_id, p_data, p_base_rev, null, null, p_op) on conflict (user_id, op_id) do nothing;
      return query select 'conflict'::text, null::bigint, null::jsonb, null::timestamptz; return;
    end if;
    begin
      insert into public.l27_docs (user_id, col, id, data, rev, deleted_at, op_id)
        values (uid, p_col, p_id, p_data, 1, case when p_delete then now() end, p_op);
    exception when unique_violation then
      insert into public.l27_conflicts (user_id, col, id, device_data, device_base_rev, server_data, server_rev, op_id)
        select uid, p_col, p_id, p_data, p_base_rev, d.data, d.rev, p_op from public.l27_docs d
        where d.user_id = uid and d.col = p_col and d.id = p_id on conflict (user_id, op_id) do nothing;
      return query select 'conflict'::text, d.rev, d.data, d.deleted_at from public.l27_docs d
        where d.user_id = uid and d.col = p_col and d.id = p_id;
      return;
    end;
    insert into public.l27_ops (user_id, op_id, col, id, rev) values (uid, p_op, p_col, p_id, 1);
    return query select 'ok'::text, 1::bigint, p_data, case when p_delete then now() end;
    return;
  end if;
  if cur.rev <> p_base_rev then
    insert into public.l27_conflicts (user_id, col, id, device_data, device_base_rev, server_data, server_rev, op_id)
      values (uid, p_col, p_id, case when p_delete then null else p_data end, p_base_rev, cur.data, cur.rev, p_op)
      on conflict (user_id, op_id) do nothing;
    return query select 'conflict'::text, cur.rev, cur.data, cur.deleted_at; return;
  end if;
  update public.l27_docs d set
    data = case when p_delete then cur.data else p_data end,
    rev = cur.rev + 1,
    deleted_at = case when p_delete then now() else null end,
    op_id = p_op
  where d.user_id = uid and d.col = p_col and d.id = p_id;
  insert into public.l27_ops (user_id, op_id, col, id, rev) values (uid, p_op, p_col, p_id, cur.rev + 1);
  return query select 'ok'::text, cur.rev + 1, case when p_delete then cur.data else p_data end, case when p_delete then now() end;
end $$;
revoke all on function public.l27_put(text, text, jsonb, bigint, uuid, boolean) from public, anon;
grant execute on function public.l27_put(text, text, jsonb, bigint, uuid, boolean) to authenticated;

-- A7. Fingerprints for comparing a backup with the database by content, record by record.
create or replace function public.l27_fingerprints()
returns table (col text, id text, rev bigint, sha256 text)
language sql stable security invoker set search_path = public as $$
  select d.col, d.id, d.rev, encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex')
  from public.l27_docs d where d.user_id = auth.uid() order by d.col, d.id;
$$;
revoke all on function public.l27_fingerprints() from public, anon;
grant execute on function public.l27_fingerprints() to authenticated;

-- Access for the signed-in app, given plainly rather than relying on defaults. Backups stay read-only (A5).
grant select, insert on public.l27_ops to authenticated;
grant select, insert, update on public.l27_conflicts to authenticated;
grant select on public.l27_backups to authenticated;
revoke all on public.l27_ops, public.l27_conflicts, public.l27_backups from anon;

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
select case when to_regproc('public.l27_put') is not null then 'Step 4b saved' else 'Step 4b NOT saved: nothing changed' end as result, (select count(*) from public.l27_docs) as records;
