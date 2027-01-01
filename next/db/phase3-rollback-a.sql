-- Rollback for Part A, only if V2 is given up entirely. It removes the moving parts and keeps every row:
-- the added columns and tables stay, with their data (backups and conflicts included), and V1 ignores them.
drop trigger if exists l27_docs_stamp on public.l27_docs;
drop function if exists public.l27_docs_stamp();
drop function if exists public.l27_put(text, text, jsonb, bigint, uuid, boolean);
drop function if exists public.l27_fingerprints();
drop function if exists public.l27_link_start();
delete from public.l27_schema where version = 'v2-part-a';
