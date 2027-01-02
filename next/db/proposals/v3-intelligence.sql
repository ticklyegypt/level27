-- PROPOSAL ONLY. Not run on production. V3 does not need this: it works with the existing l27_docs table.
-- Optional: keep Ask conversations on every device. Every row belongs to one user and is readable only by them.
begin;
create table if not exists public.l27_ai_messages (
  user_id uuid not null default auth.uid() references auth.users (id),
  id uuid not null default gen_random_uuid(),
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  body jsonb not null,               -- the question, or the checked AssistantResponse (no raw records)
  created_at timestamptz not null default now(),
  expires_at timestamptz,            -- retention: null keeps it until you delete it
  primary key (user_id, id)
);
alter table public.l27_ai_messages enable row level security;
create policy "own ai messages read" on public.l27_ai_messages for select using (auth.uid() = user_id);
create policy "own ai messages add" on public.l27_ai_messages for insert with check (auth.uid() = user_id);
create policy "own ai messages delete" on public.l27_ai_messages for delete using (auth.uid() = user_id);
-- No update policy: messages are kept as written.
commit;
-- Rollback: drop table if exists public.l27_ai_messages;
