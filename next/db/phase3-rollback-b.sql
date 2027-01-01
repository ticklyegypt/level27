-- Rollback for Part B, only if V2 has to be taken back to V1 after launch. Part A stays: V1 works with it.
drop trigger if exists l27_docs_guard on public.l27_docs;
drop function if exists public.l27_docs_guard();
alter function public.l27_put(text, text, jsonb, bigint, uuid, boolean) security invoker;
grant insert, update, delete on public.l27_docs to authenticated;
grant insert on public.l27_ops to authenticated;
grant insert on public.l27_conflicts to authenticated;
create policy "own docs delete" on public.l27_docs for delete using (auth.uid() = user_id);
-- The link to auth.users stays "on delete restrict" on purpose: deleting the account must never delete the data.
delete from public.l27_schema where version = 'v2-part-b';
