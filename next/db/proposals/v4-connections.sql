-- PROPOSAL ONLY. Not run on production. Needed by the Google Calendar gateway (and later Drive and Health Connect).
-- Tokens are stored encrypted by the gateway, and no device can read the token column: only the server function can.
begin;
create table if not exists public.l27_connections (
  user_id uuid not null references auth.users (id) on delete cascade,
  connector text not null check (connector ~ '^[a-z0-9-]{2,40}$'),
  status text not null default 'off' check (status in ('off', 'connected', 'error', 'revoked')),
  scopes text[] not null default '{}',
  token_sealed text,                 -- AES-GCM, key held only by the server function
  cursor text,
  updated_at timestamptz not null default now(),
  primary key (user_id, connector)
);
alter table public.l27_connections enable row level security;
revoke all on public.l27_connections from anon, authenticated;
grant select (user_id, connector, status, scopes, updated_at) on public.l27_connections to authenticated;
create policy "own connections read" on public.l27_connections for select to authenticated using (auth.uid() = user_id);
-- One-time states for the Google consent round trip (10 minutes). Server only.
create table if not exists public.l27_connect_states (
  state text primary key, user_id uuid not null references auth.users (id) on delete cascade, expires_at timestamptz not null
);
alter table public.l27_connect_states enable row level security;
revoke all on public.l27_connect_states from anon, authenticated;
commit;
-- Rollback: drop table if exists public.l27_connect_states; drop table if exists public.l27_connections;
