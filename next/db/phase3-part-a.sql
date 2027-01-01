-- A1. Version, delete mark and server order on every record. Existing rows start at version 1 and keep working.
alter table public.l27_docs
  add column if not exists rev bigint not null default 0,
  add column if not exists deleted_at timestamptz,
  add column if not exists op_id uuid,
  add column if not exists server_seq bigint;

-- A2. A server-side counter, so devices can ask for "everything changed since N" without trusting device clocks.
create sequence if not exists public.l27_docs_seq;
-- Existing rows get version 1 and a server order first, before the trigger exists, so their last-changed times stay as they are.
update public.l27_docs set rev = 1, server_seq = nextval('public.l27_docs_seq') where server_seq is null;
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
create index if not exists l27_docs_user_seq on public.l27_docs (user_id, server_seq);
-- V1 saves as the signed-in user, and the trigger draws the next number for it, so that user needs the counter.
grant usage, select on sequence public.l27_docs_seq to authenticated, service_role;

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

-- A8. Device linking, approved on a device that's already signed in. It replaces today's link that carries the password.
--     1. The new device makes a long random secret and sends only its fingerprint. It gets a 6-digit code to show.
--     2. On a signed-in device you type that code, which approves the request for your account.
--     3. The new device sends its secret to the l27-link server function, which calls l27_link_redeem and signs it in.
--     Codes last 5 minutes and work once. Only fingerprints are stored. 5 wrong codes lock approving for 15 minutes.
create table if not exists public.l27_link_requests (
  request_hash text primary key,
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  approved_by uuid references auth.users (id) on delete cascade,
  approved_at timestamptz,
  used_at timestamptz
);
create unique index if not exists l27_link_open_code on public.l27_link_requests (code_hash)
  where approved_by is null and used_at is null;
alter table public.l27_link_requests enable row level security;
-- No rules: no device can read or write this table directly.

create table if not exists public.l27_link_fails (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists l27_link_fails_user_at on public.l27_link_fails (user_id, at);
alter table public.l27_link_fails enable row level security;

create or replace function public.l27_link_request(p_secret_hash text)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  c text;
  e timestamptz := now() + interval '5 minutes';
begin
  if p_secret_hash is null or p_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad request' using errcode = '22023';
  end if;
  -- Codes that ran out stop blocking new ones. Their rows stay for a day as a record, then go.
  update public.l27_link_requests r set used_at = now()
    where r.used_at is null and r.approved_by is null and r.expires_at < now();
  delete from public.l27_link_requests r where r.created_at < now() - interval '1 day';
  if (select count(*) from public.l27_link_requests r where r.used_at is null and r.expires_at > now()) >= 20 then
    raise exception 'too many link requests, try again in a few minutes' using errcode = '53400';
  end if;
  loop
    c := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    begin
      insert into public.l27_link_requests (request_hash, code_hash, expires_at)
        values (p_secret_hash, encode(sha256(convert_to(c, 'UTF8')), 'hex'), e);
      exit;
    exception when unique_violation then
      if exists (select 1 from public.l27_link_requests r where r.request_hash = p_secret_hash) then
        raise exception 'bad request' using errcode = '22023';
      end if;
      -- The same code is already waiting for another request: draw again.
    end;
  end loop;
  return query select c, e;
end $$;
revoke all on function public.l27_link_request(text) from public;
grant execute on function public.l27_link_request(text) to anon, authenticated;

create or replace function public.l27_link_approve(p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if (select count(*) from public.l27_link_fails f where f.user_id = uid and f.at > now() - interval '15 minutes') >= 5 then
    raise exception 'too many wrong codes, wait 15 minutes' using errcode = '53400';
  end if;
  update public.l27_link_requests r set approved_by = uid, approved_at = now()
    where r.code_hash = encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex')
      and r.approved_by is null and r.used_at is null and r.expires_at > now();
  if found then return 'approved'; end if;
  insert into public.l27_link_fails (user_id) values (uid);
  return 'wrong code';
end $$;
revoke all on function public.l27_link_approve(text) from public, anon;
grant execute on function public.l27_link_approve(text) to authenticated;

-- Called only by the l27-link server function with the service key. It gives back the account to sign in, once.
create or replace function public.l27_link_redeem(p_secret text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  who uuid;
begin
  update public.l27_link_requests r set used_at = now()
    where r.request_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')
      and r.approved_by is not null and r.used_at is null and r.expires_at > now()
    returning r.approved_by into who;
  return who;
end $$;
revoke all on function public.l27_link_redeem(text) from public, anon, authenticated;
grant execute on function public.l27_link_redeem(text) to service_role;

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
insert into public.l27_schema (version, note) values ('v2-part-a', 'Versions, change log, conflicts, backups, atomic save, device linking, nightly backups, history')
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
