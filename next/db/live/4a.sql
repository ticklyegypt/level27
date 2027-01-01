-- Step 4a. A1 and A2: version, delete mark and server order on each record, and the trigger that stamps them.
-- One transaction: it all goes in, or none of it does. Your records and V1's access rules are checked at the end.
begin;
-- Guard: note every record and rule as it is now. If anything about them differs at the end, nothing is saved.
create temp table l27_pre on commit drop as
  select user_id, col, id, updated_at, encode(sha256(convert_to(data::text, 'UTF8')), 'hex') as sha from public.l27_docs;
create temp table l27_pre_rules on commit drop as
  select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'l27_docs') as rules,
         (select count(*) from pg_constraint where conrelid = 'public.l27_docs'::regclass and contype = 'f') as links;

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
select case when exists (select 1 from pg_trigger where tgname = 'l27_docs_stamp') then 'Step 4a saved' else 'Step 4a NOT saved: nothing changed' end as result, (select count(*) from public.l27_docs) as records;
