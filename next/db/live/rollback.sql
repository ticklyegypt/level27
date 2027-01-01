-- Rollback of Part A. Works after 4a, 4b or 4c. Removes the new trigger, functions and schedules; keeps every record,
-- every added column and table, and their rows. V1 keeps working as it did before.
begin;
drop trigger if exists l27_docs_stamp on public.l27_docs;
drop function if exists public.l27_docs_stamp();
drop function if exists public.l27_put(text, text, jsonb, bigint, uuid, boolean);
drop function if exists public.l27_fingerprints();
drop function if exists public.l27_link_request(text);
drop function if exists public.l27_link_approve(text);
drop function if exists public.l27_link_redeem(text);
drop function if exists public.l27_backup_now(text);
drop function if exists public.l27_backup_nightly();
drop function if exists public.l27_backup_make(uuid, text);
drop function if exists public.l27_history_tidy();
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('l27-backup-nightly', 'l27-history-tidy');
  end if;
end $$;
do $$ begin if to_regclass('public.l27_schema') is not null then delete from public.l27_schema where version = 'v2-part-a'; end if; end $$;
commit;
select 'Rollback done' as result, (select count(*) from public.l27_docs) as records;
