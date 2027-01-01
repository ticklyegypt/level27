-- Emergency rollback: restores original app writes without deleting user records.
-- Account deletion remains restricted intentionally.
begin;
set local lock_timeout = '5s';
drop trigger if exists l27_docs_guard on public.l27_docs;
drop function if exists public.l27_docs_guard();
alter function public.l27_put(text,text,jsonb,bigint,uuid,boolean) security invoker;
grant insert,update,delete on public.l27_docs to authenticated;
grant insert on public.l27_ops to authenticated;
grant insert on public.l27_conflicts to authenticated;
drop policy if exists "own docs delete" on public.l27_docs;
drop policy if exists "own rows delete" on public.l27_docs;
create policy "own rows delete" on public.l27_docs for delete using (auth.uid()=user_id);
delete from public.l27_schema where version='v2-part-b';
commit;
