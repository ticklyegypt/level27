-- Undo: removes only the three status columns (and the delivery times they hold). Devices stay as they are.
-- Put the previous l27-push back first (push-v4-next/rollback-live-v3.ts), because the new one writes these columns.
begin;
alter table public.l27_push_subs drop column if exists last_fail;
alter table public.l27_push_subs drop column if exists last_fail_at;
alter table public.l27_push_subs drop column if exists last_ok_at;
commit;
