-- Level 27: let a device report that it showed a reminder (Jan 2, evening). Two empty columns on l27_push_subs.
-- Nothing existing is changed, moved or removed; no rows are written; row security is unchanged.
begin;
alter table public.l27_push_subs add column if not exists last_rid text;            -- one-time id of the last notification the push service accepted for this device
alter table public.l27_push_subs add column if not exists last_seen_at timestamptz; -- when this device last reported showing it
commit;
