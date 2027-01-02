-- Link step 3 of 4. Read-only check after step 2. Changes nothing.
select 'tables have row security on' as item,
  (select string_agg(relname || ' ' || relrowsecurity, ', ') from pg_class where relname in ('l27_link_requests', 'l27_link_fails'))::text as value,
  (select bool_and(relrowsecurity) and count(*) = 2 from pg_class where relname in ('l27_link_requests', 'l27_link_fails') and relnamespace = 'public'::regnamespace) as ok
union all select 'no access rules on the new tables', (select count(*)::text from pg_policies where tablename in ('l27_link_requests', 'l27_link_fails')),
  (select count(*) = 0 from pg_policies where tablename in ('l27_link_requests', 'l27_link_fails'))
union all select 'devices cannot read or write the new tables directly',
  (select count(*)::text from information_schema.role_table_grants where table_name in ('l27_link_requests', 'l27_link_fails') and grantee in ('anon', 'authenticated')),
  (select count(*) = 0 from information_schema.role_table_grants where table_name in ('l27_link_requests', 'l27_link_fails') and grantee in ('anon', 'authenticated'))
union all select 'signed-out devices may only ask for a code',
  concat_ws(', ', case when has_function_privilege('anon', 'public.l27_link_request(text)', 'execute') then 'request' end,
                  case when has_function_privilege('anon', 'public.l27_link_approve(text)', 'execute') then 'APPROVE' end,
                  case when has_function_privilege('anon', 'public.l27_link_redeem(text)', 'execute') then 'REDEEM' end),
  has_function_privilege('anon', 'public.l27_link_request(text)', 'execute') and not has_function_privilege('anon', 'public.l27_link_approve(text)', 'execute')
    and not has_function_privilege('anon', 'public.l27_link_redeem(text)', 'execute')
union all select 'signed-in devices may approve, but never redeem',
  concat_ws(', ', case when has_function_privilege('authenticated', 'public.l27_link_approve(text)', 'execute') then 'approve' end,
                  case when has_function_privilege('authenticated', 'public.l27_link_redeem(text)', 'execute') then 'REDEEM' end),
  has_function_privilege('authenticated', 'public.l27_link_approve(text)', 'execute') and not has_function_privilege('authenticated', 'public.l27_link_redeem(text)', 'execute')
union all select 'database version log', (select string_agg(version, ', ' order by applied_at) from public.l27_schema), exists (select 1 from public.l27_schema where version = 'v2-link')
union all select 'records', (select count(*)::text from public.l27_docs), true;
