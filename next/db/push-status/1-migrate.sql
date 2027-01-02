-- Level 27: remember when each device last received a notification, and the last failure (Jan 2, evening).
-- Adds three empty columns to l27_push_subs. Nothing existing is changed, moved or removed; no rows are written.
-- Row security is unchanged: each person still reads only their own devices. Only the reminder service fills them.
begin;
alter table public.l27_push_subs add column if not exists last_ok_at timestamptz;   -- last time the push service accepted a notification for this device
alter table public.l27_push_subs add column if not exists last_fail_at timestamptz; -- last time it refused or failed
alter table public.l27_push_subs add column if not exists last_fail text;           -- only the HTTP status or "error", never message text
commit;
