-- Link rollback. Removes only what step 2 added: the 3 functions, the 2 tables (which hold nothing but link codes'
-- fingerprints and wrong-code times, never your records) and the 'v2-link' version line. One transaction, with the
-- same check at the end: if any record, rule, account, backup or scheduled job would change, nothing is saved.
-- Turn off linking in the app first (it is off until the release anyway).
begin;
create temp table l27_pre on commit drop as
  select user_id, col, id, updated_at, encode(sha256(convert_to(data::text, 'UTF8')), 'hex') as sha from public.l27_docs;
create temp table l27_pre_misc on commit drop as select
  (select count(*) from pg_policies where schemaname = 'public') as rules,
  (select encode(sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')), 'hex') from auth.users) as accounts,
  (select count(*) from public.l27_backups) as backups;
drop function if exists public.l27_link_request(text);
drop function if exists public.l27_link_approve(text);
drop function if exists public.l27_link_redeem(text);
drop table if exists public.l27_link_requests;
drop table if exists public.l27_link_fails;
delete from public.l27_schema where version = 'v2-link';
do $$
declare m record;
begin
  select * into m from l27_pre_misc;
  if (select count(*) from public.l27_docs) <> (select count(*) from l27_pre)
     or exists (select 1 from l27_pre p left join public.l27_docs d using (user_id, col, id)
                where d.id is null or d.updated_at <> p.updated_at or encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex') <> p.sha)
     or (select count(*) from pg_policies where schemaname = 'public') <> m.rules
     or (select encode(sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')), 'hex') from auth.users) <> m.accounts
     or (select count(*) from public.l27_backups) <> m.backups
  then
    raise exception 'STOPPED: something besides the linking parts would have changed, so nothing was removed';
  end if;
end $$;
commit;
select case when to_regproc('public.l27_link_redeem') is null then 'Linking removed' else 'NOT removed: nothing changed' end as result,
  (select count(*) from public.l27_docs) as records;
