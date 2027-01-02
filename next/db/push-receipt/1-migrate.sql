-- Level 27: phone receipts for reminders (Jan 2, evening). Five empty columns on l27_push_subs, one set per device.
-- Nothing existing is changed, moved or removed; no rows are written; row security is unchanged; no new scheduled job
-- (the reminder service's own 5-minute run clears expired ids once a day).
begin;
alter table public.l27_push_subs add column if not exists last_rid text;              -- one-time id of the latest notification the push service accepted for this device
alter table public.l27_push_subs add column if not exists last_rid_at timestamptz;    -- when that id was made; it is refused after 24 hours and then cleared
alter table public.l27_push_subs add column if not exists rid_state text;             -- 'sent', 'shown' or 'opened' for that id; each step counts once
alter table public.l27_push_subs add column if not exists last_seen_at timestamptz;   -- last time this device reported showing a reminder
alter table public.l27_push_subs add column if not exists last_opened_at timestamptz; -- last time a reminder was tapped open on this device (not "read")
commit;
