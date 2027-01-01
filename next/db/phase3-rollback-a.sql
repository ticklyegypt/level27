-- Rollback for Part A, only if V2 is given up entirely. It removes the moving parts and keeps every row:
-- the added columns and tables stay, with their data (backups and conflicts included), and V1 ignores them.
-- The nightly backup and history jobs stop.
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
