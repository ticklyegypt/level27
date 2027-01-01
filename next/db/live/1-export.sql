-- Step 1. Read-only. Copies every Level 27 record and the reminder device lists into one JSON value, with a fingerprint of each record.
-- The reminder private key (l27_push_keys) is left out on purpose: it is a secret and Part A doesn't touch it.
select jsonb_pretty(jsonb_build_object(
  'made_at', now(),
  'counts', jsonb_build_object(
    'l27_docs', (select count(*) from public.l27_docs),
    'l27_push_subs', (select count(*) from public.l27_push_subs),
    'l27_push_sent', (select count(*) from public.l27_push_sent)),
  'l27_docs', (select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', d.user_id, 'col', d.col, 'id', d.id, 'updated_at', d.updated_at, 'data', d.data,
      'sha256', encode(sha256(convert_to(d.data::text, 'UTF8')), 'hex')) order by d.col, d.id), '[]'::jsonb) from public.l27_docs d),
  'l27_push_subs', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.l27_push_subs s),
  'l27_push_sent', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.l27_push_sent t)
)) as backup;
