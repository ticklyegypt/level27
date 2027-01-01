-- A1. Version, delete mark and server order on every record. Existing rows start at version 1 and keep working.
alter table public.l27_docs
  add column if not exists rev bigint not null default 0,
  add column if not exists deleted_at timestamptz,
  add column if not exists op_id uuid,
  add column if not exists server_seq bigint;

-- A2. A server-side counter, so devices can ask for "everything changed since N" without trusting device clocks.
create sequence if not exists public.l27_docs_seq;
create or replace function public.l27_docs_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  -- A save from V1 doesn't know about versions, so the version is raised here. V2 then sees V1's change as a change.
  if tg_op = 'INSERT' and new.rev < 1 then new.rev := 1; end if;
  if tg_op = 'UPDATE' and new.rev = old.rev then new.rev := old.rev + 1; end if;
  new.server_seq := nextval('public.l27_docs_seq');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists l27_docs_stamp on public.l27_docs;
create trigger l27_docs_stamp before insert or update on public.l27_docs
  for each row execute function public.l27_docs_stamp();
update public.l27_docs set server_seq = nextval('public.l27_docs_seq') where server_seq is null;
create index if not exists l27_docs_user_seq on public.l27_docs (user_id, server_seq);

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
create policy "own ops read" on public.l27_ops for select using (auth.uid() = user_id);
create policy "own ops add" on public.l27_ops for insert with check (auth.uid() = user_id);

-- A4. Conflicts are kept on the server for your review, with both versions.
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
  resolved_at timestamptz,
  resolution text check (resolution in ('device', 'server', 'merged'))
);
alter table public.l27_conflicts enable row level security;
create policy "own conflicts read" on public.l27_conflicts for select using (auth.uid() = user_id);
create policy "own conflicts add" on public.l27_conflicts for insert with check (auth.uid() = user_id);
create policy "own conflicts resolve" on public.l27_conflicts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A5. Backups that can't be changed or deleted from the app, and aren't deleted with the account (no cascade link).
create table if not exists public.l27_backups (
  user_id uuid not null default auth.uid(),
  backup_id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('auto', 'manual', 'before-change')),
  created_at timestamptz not null default now(),
  row_count int not null,
  fingerprint text not null,
  payload jsonb not null
);
alter table public.l27_backups enable row level security;
create policy "own backups read" on public.l27_backups for select using (auth.uid() = user_id);
create policy "own backups add" on public.l27_backups for insert with check (auth.uid() = user_id);
-- No update or delete policy: a saved backup can only be read.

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
      return query select 'conflict'::text, null::bigint, null::jsonb, null::timestamptz; return;
    end if;
    begin
      insert into public.l27_docs (user_id, col, id, data, rev, deleted_at, op_id)
        values (uid, p_col, p_id, p_data, 1, case when p_delete then now() end, p_op);
    exception when unique_violation then
      return query select 'conflict'::text, d.rev, d.data, d.deleted_at from public.l27_docs d
        where d.user_id = uid and d.col = p_col and d.id = p_id;
      return;
    end;
    insert into public.l27_ops (user_id, op_id, col, id, rev) values (uid, p_op, p_col, p_id, 1);
    return query select 'ok'::text, 1::bigint, p_data, case when p_delete then now() end;
    return;
  end if;
  if cur.rev <> p_base_rev then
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
