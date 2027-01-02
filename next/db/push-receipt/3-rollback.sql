-- Undo: put the previous l27-push back first (push-receipt/rollback-live-v4.ts), then remove only these five columns.
begin;
alter table public.l27_push_subs drop column if exists last_opened_at;
alter table public.l27_push_subs drop column if exists last_seen_at;
alter table public.l27_push_subs drop column if exists rid_state;
alter table public.l27_push_subs drop column if exists last_rid_at;
alter table public.l27_push_subs drop column if exists last_rid;
commit;
