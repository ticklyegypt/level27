begin;
set local lock_timeout = '5s';
set local statement_timeout = '25s';
-- All changes are transactional. No rows from l27_docs are deleted or rewritten.
do $check$ begin
 if not exists (select 1 from public.l27_schema where version='v2-part-a') then raise exception 'Part A missing'; end if;
 if exists (select 1 from public.l27_schema where version='v2-part-b') then raise exception 'Part B already applied'; end if;
 if not exists (select 1 from public.l27_backups where kind='before-change' and created_at > now()-interval '15 minutes') then raise exception 'A fresh backup is required'; end if;
 if has_schema_privilege('authenticated','public','CREATE') or has_schema_privilege('anon','public','CREATE') then raise exception 'Public schema is writable'; end if;
end $check$;
create or replace function public.l27_docs_guard() returns trigger
language plpgsql set search_path = pg_catalog, public as $guard$
begin
 if tg_op = 'INSERT' and new.rev <> 1 then raise exception 'Level 27: this version of the app is read-only' using errcode='42501'; end if;
 if tg_op = 'UPDATE' and new.rev <> old.rev + 1 then raise exception 'Level 27: this version of the app is read-only' using errcode='42501'; end if;
 return new;
end $guard$;
drop trigger if exists l27_docs_guard on public.l27_docs;
create trigger l27_docs_guard before insert or update on public.l27_docs for each row execute function public.l27_docs_guard();
drop policy if exists "own docs delete" on public.l27_docs;
drop policy if exists "own rows delete" on public.l27_docs;
alter table public.l27_docs drop constraint l27_docs_user_id_fkey;
alter table public.l27_docs add constraint l27_docs_user_id_fkey foreign key (user_id) references auth.users(id) on delete restrict;
alter function public.l27_put(text,text,jsonb,bigint,uuid,boolean) security definer;
alter function public.l27_put(text,text,jsonb,bigint,uuid,boolean) set search_path to pg_catalog, public;
revoke insert, update, delete, truncate, references, trigger on public.l27_docs from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.l27_ops from anon, authenticated;
revoke insert, delete, truncate, references, trigger on public.l27_conflicts from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.l27_backups from anon, authenticated;
do $verify$ begin
 if has_table_privilege('authenticated','public.l27_docs','INSERT') or has_table_privilege('authenticated','public.l27_docs','UPDATE') or has_table_privilege('authenticated','public.l27_docs','DELETE') or has_table_privilege('authenticated','public.l27_docs','TRUNCATE') then raise exception 'Direct writes are still allowed'; end if;
 if not has_table_privilege('authenticated','public.l27_docs','SELECT') then raise exception 'Account read access missing'; end if;
 if not has_function_privilege('authenticated','public.l27_put(text,text,jsonb,bigint,uuid,boolean)','EXECUTE') or has_function_privilege('anon','public.l27_put(text,text,jsonb,bigint,uuid,boolean)','EXECUTE') then raise exception 'Safe save permission check failed'; end if;
 if not exists (select 1 from pg_constraint where conrelid='public.l27_docs'::regclass and conname='l27_docs_user_id_fkey' and confdeltype='r') then raise exception 'Account delete guard missing'; end if;
end $verify$;
insert into public.l27_schema(version,note) values('v2-part-b','Old versions read-only, writes only through l27_put; deletion restricted');
commit;
