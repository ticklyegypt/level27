-- Link step 2 of 4. Device linking, database part (the A8 section that was left out of the live Part A on Jan 1).
-- Additive: 2 new tables and 3 new functions, nothing existing is changed or removed. One transaction: it all goes in,
-- or none of it does. At the end it checks that your records, access rules, accounts, backups and scheduled jobs are
-- exactly as they were; if anything differs, nothing is saved.
--   1. The new device makes a long random secret and sends only its fingerprint. It gets a 6-digit code to show.
--   2. On a signed-in device you type that code, which approves the request for your account.
--   3. The new device sends its secret to the l27-link server function, which calls l27_link_redeem and signs it in.
-- Codes last 5 minutes and work once. Only fingerprints are stored. 5 wrong codes lock approving for 15 minutes.
-- At most 20 codes can be waiting at once, for the whole project.
begin;
create temp table l27_pre on commit drop as
  select user_id, col, id, updated_at, encode(sha256(convert_to(data::text, 'UTF8')), 'hex') as sha from public.l27_docs;
create temp table l27_pre_misc on commit drop as select
  (select count(*) from pg_policies where schemaname = 'public') as rules,
  (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') as links,
  (select encode(sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')), 'hex') from auth.users) as accounts,
  (select count(*) from public.l27_backups) as backups,
  (select count(*) from public.l27_ops) as ops,
  (select count(*) from public.l27_conflicts) as conflicts,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth') as auth_functions;
create temp table l27_pre_jobs (jobname text, schedule text, command text, active boolean) on commit drop;
do $$ begin
  if to_regclass('cron.job') is not null then
    execute 'insert into l27_pre_jobs select jobname, schedule, command, active from cron.job';
  end if;
end $$;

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
revoke all on public.l27_link_requests from anon, authenticated;
-- No rules: no device can read or write this table directly, only the three functions below.

create table if not exists public.l27_link_fails (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists l27_link_fails_user_at on public.l27_link_fails (user_id, at);
alter table public.l27_link_fails enable row level security;
revoke all on public.l27_link_fails from anon, authenticated;

create or replace function public.l27_link_request(p_secret_hash text)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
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
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  delete from public.l27_link_fails f where f.at < now() - interval '1 day';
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
language plpgsql security definer set search_path = public, pg_temp as $$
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

insert into public.l27_schema (version, note) values ('v2-link', 'Device linking: requests, wrong-code lock, request/approve/redeem')
  on conflict (version) do nothing;

do $$
declare m record; n_jobs int; n_same int;
begin
  select * into m from l27_pre_misc;
  if to_regclass('cron.job') is not null then
    execute 'select count(*) from cron.job' into n_jobs;
    execute 'select count(*) from cron.job j join l27_pre_jobs p using (jobname) where j.schedule = p.schedule and j.command = p.command and j.active = p.active' into n_same;
  else n_jobs := 0; n_same := 0; end if;
  if (select count(*) from public.l27_docs) <> (select count(*) from l27_pre)
     or exists (select 1 from l27_pre p left join public.l27_docs d using (user_id, col, id)
                where d.id is null or d.updated_at <> p.updated_at or encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex') <> p.sha)
     or (select count(*) from pg_policies where schemaname = 'public') <> m.rules
     or (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') <> m.links
     or (select encode(sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')), 'hex') from auth.users) <> m.accounts
     or (select count(*) from public.l27_backups) <> m.backups
     or (select count(*) from public.l27_ops) <> m.ops
     or (select count(*) from public.l27_conflicts) <> m.conflicts
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth') <> m.auth_functions
     or n_jobs <> (select count(*) from l27_pre_jobs) or n_same <> n_jobs
  then
    raise exception 'STOPPED: a record, rule, account, backup or scheduled job would have changed, so nothing was saved';
  end if;
end $$;
commit;
select case when to_regproc('public.l27_link_redeem') is not null then 'Link step 2 saved' else 'Link step 2 NOT saved: nothing changed' end as result,
  (select count(*) from public.l27_docs) as records;
