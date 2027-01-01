-- A stand-in for Supabase, on this cloud computer only: auth schema, roles, auth.uid(), and V1's l27_docs as it is today.
create role service_role nologin;
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.l27_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  col text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);
alter table public.l27_docs enable row level security;
create policy "own docs read" on public.l27_docs for select using (auth.uid() = user_id);
create policy "own docs add" on public.l27_docs for insert with check (auth.uid() = user_id);
create policy "own docs change" on public.l27_docs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own docs delete" on public.l27_docs for delete using (auth.uid() = user_id);
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;

insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.l27_docs (user_id, col, id, data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'settings', 'settings', '{"name": "Sample"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tasks', 't1', '{"title": "Sample task"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'days', '2027-01-01', '{"water": 4}');
