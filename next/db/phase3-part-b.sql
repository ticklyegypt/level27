-- B1. Only saves that raise the version by exactly one are accepted. V1 never sends a version, so its saves are refused.
create or replace function public.l27_docs_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.rev <> 1 then
    raise exception 'Level 27: this version of the app is read-only' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.rev <> old.rev + 1 then
    raise exception 'Level 27: this version of the app is read-only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists l27_docs_guard on public.l27_docs;
create trigger l27_docs_guard before insert or update on public.l27_docs
  for each row execute function public.l27_docs_guard();

-- B2. No direct deletes. V2 marks records deleted through l27_put, so nothing is lost by mistake.
drop policy if exists "own docs delete" on public.l27_docs;
drop policy if exists "own rows delete" on public.l27_docs;

-- B3. Finding 29: deleting the account no longer deletes the data with it.
--     The name of the existing link is checked first with the query in 23.7 and put in here.
alter table public.l27_docs drop constraint if exists l27_docs_user_id_fkey;
alter table public.l27_docs add constraint l27_docs_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete restrict;

-- B4. Writes go through l27_put only. It now runs with its own rights, and devices lose direct write access,
--     so an old copy of the app can't write at all, even one that sends a version number.
alter function public.l27_put(text, text, jsonb, bigint, uuid, boolean) security definer;
revoke insert, update, delete, truncate, references, trigger on public.l27_docs from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.l27_ops from anon, authenticated;
revoke insert, delete, truncate, references, trigger on public.l27_conflicts from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.l27_backups from anon, authenticated;

-- B5. Record that Part B is in place.
insert into public.l27_schema (version, note) values ('v2-part-b', 'Old versions read-only, writes only through l27_put')
  on conflict (version) do nothing;
