#!/bin/bash
# Tests the device-linking migration on a throwaway local Postgres 16 (socket /tmp/pgt, port 55432), made to look like
# the live project on Jan 2: V1's table, the live Part A steps 4a to 4c, the reminder tables and 3 scheduled jobs.
# Fake accounts and made-up records only.
L=$(cd "$(dirname "$0")" && pwd); DB=$L/..
P="psql -h /tmp/pgt -p 55432 -U postgres -d l27link -X -q -t -A"
A=aaaaaaaa-0000-0000-0000-000000000001; B=bbbbbbbb-0000-0000-0000-000000000002
pass=0; fail=0
as() { local who=$1; shift
  case $who in anon) $P -c "set role anon; $*" 2>&1;; svc) $P -c "set role service_role; $*" 2>&1;;
    *) $P -c "set role authenticated; set request.jwt.claim.sub = '$who'; $*" 2>&1;; esac; }
same() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "pass  $1"; else fail=$((fail+1)); echo "FAIL  $1  -> $3"; fi; }
check() { local v; v=$(printf '%s' "$3" | tr '\n' ' ' | sed 's/ *$//'); if grep -Eq "$2" <<< "$v"; then pass=$((pass+1)); echo "pass  $1"; else fail=$((fail+1)); echo "FAIL  $1  -> $3"; fi; }
secret() { printf '%s%s' "$(openssl rand -hex 16)" "$(openssl rand -hex 16)"; }
hash() { printf '%s' "$1" | sha256sum | cut -c1-64; }
docs_sig() { $P -c "select count(*) || ':' || encode(sha256(convert_to(string_agg(user_id || col || id || updated_at::text || data::text, ',' order by user_id, col, id), 'UTF8')), 'hex') from public.l27_docs"; }
jobs_sig() { $P -c "select string_agg(jobname || '|' || schedule || '|' || command || '|' || active, ';' order by jobname) from cron.job"; }

psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "drop database if exists l27link" -c "create database l27link" >/dev/null
$P -f /tmp/pgt/env.sql >/dev/null 2>&1
$P -c "grant usage on schema public to service_role; grant all on all tables in schema public to service_role; create extension if not exists pgcrypto" >/dev/null 2>&1
for s in 4a 4b 4c; do $P -v ON_ERROR_STOP=1 -f $DB/live/$s.sql >/dev/null 2>&1 || echo "setup: live $s failed"; done
# The live project also has Part B (v2-part-b). It needs a fresh backup first, as on the live project.
if [ "${L27_PART_B:-1}" = 1 ]; then $P -c "select l27_backup_make('$A', 'before-change')" >/dev/null; $P -v ON_ERROR_STOP=1 -f $DB/phase3-part-b.sql >/dev/null 2>&1 || echo "setup: Part B failed"; fi
$P -v ON_ERROR_STOP=1 -c "$(sed '/create extension/,$d' $DB/../../push/setup.sql)" >/dev/null 2>&1 || echo "setup: push tables failed"
$P -c "create schema cron; create table cron.job (jobid serial, jobname text, schedule text, command text, active boolean default true);
  insert into cron.job (jobname, schedule, command) values ('l27-reminders', '*/5 * * * *', 'select net.http_post(...)'),
  ('l27-backup-nightly', '30 0 * * *', 'select public.l27_backup_nightly()'), ('l27-history-tidy', '0 1 * * 6', 'select public.l27_history_tidy()')" >/dev/null
check "Stand-in looks like the live project (Part A 4a-4c and Part B in place, no linking yet)" '^v2-part-a(,v2-part-b)?\|$' "$($P -c "select string_agg(version, ',') || '|' || coalesce(to_regproc('public.l27_link_redeem')::text, '') from public.l27_schema")"

echo "== Backup first"
out=$($P -f $L/1-backup.sql 2>&1); check "Fresh backup made and all 4 checks true" '^([^|]*\|[^|]*\|t ?){4}$' "$(echo "$out" | grep '|' | tr '\n' ' ')"

D0=$(docs_sig); J0=$(jobs_sig); U0=$($P -c "select count(*) from auth.users")
echo "== Migration"
out=$($P -v ON_ERROR_STOP=1 -f $L/2-migrate.sql 2>&1); check "Migration runs and is saved" 'Link step 2 saved' "$out"
check "Records unchanged by the migration" "^$D0$" "$(docs_sig)"
same "Scheduled jobs unchanged" "$J0" "$(jobs_sig)"
check "Accounts unchanged" "^$U0$" "$($P -c "select count(*) from auth.users")"
out=$($P -v ON_ERROR_STOP=1 -f $L/2-migrate.sql 2>&1); check "Migration can run twice with no error" 'Link step 2 saved' "$out"
check "Version recorded once" '^1$' "$($P -c "select count(*) from l27_schema where version = 'v2-link'")"
out=$($P -f $L/3-check.sql 2>&1); check "Read-only check: all 7 lines true" '^([^|]*\|[^|]*\|t ?){7}$' "$(echo "$out" | tr '\n' ' ')"

echo "== Guard"
$P -c "drop database if exists l27link_g" >/dev/null 2>&1; psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "create database l27link_g template l27link" >/dev/null 2>&1
$P -d l27link_g -f $L/4-rollback.sql >/dev/null 2>&1
out=$(sed "s/^insert into public.l27_schema (version, note) values ('v2-link'/set local session_replication_role = replica; update public.l27_docs set data = '{\"x\":1}' where id = 't1'; set local session_replication_role = origin;\n&/" $L/2-migrate.sql | psql -h /tmp/pgt -p 55432 -U postgres -d l27link_g -X -q -t -A 2>&1)
check "A record change during the migration stops it and nothing is saved" 'STOPPED.*NOT saved' "$(echo $out)"
check "... the record is as it was" '^\{"title": "Sample task"\}$' "$(psql -h /tmp/pgt -p 55432 -U postgres -d l27link_g -X -q -t -A -c "select data from l27_docs where id = 't1'")"
psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "drop database l27link_g" >/dev/null 2>&1

echo "== Row security and access"
check "Signed-out devices can't read link requests" 'permission denied' "$(as anon 'select count(*) from l27_link_requests')"
check "Signed-in devices can't read link requests" 'permission denied' "$(as $A 'select count(*) from l27_link_requests')"
check "Signed-in devices can't add link requests directly" 'permission denied' "$(as $A "insert into l27_link_requests values ('x','y',now(),now()+interval '1 hour','$A',now(),null)")"
check "Signed-in devices can't read or clear wrong-code times" 'permission denied.*permission denied' "$(as $A 'select count(*) from l27_link_fails'; as $A 'delete from l27_link_fails')"
check "Signed-out devices can't approve" 'permission denied' "$(as anon "select l27_link_approve('123456')")"
check "Signed-out devices can't redeem" 'permission denied' "$(as anon "select l27_link_redeem('$(secret)')")"
check "Signed-in devices can't redeem" 'permission denied' "$(as $A "select l27_link_redeem('$(secret)')")"

echo "== The link itself"
S1=$(secret); H1=$(hash $S1)
code=$(as anon "select code from l27_link_request('$H1')")
check "A signed-out device gets a 6-digit code" '^[0-9]{6}$' "$code"
check "Only fingerprints are stored, never the code or the secret" '^0$' "$($P -c "select count(*) from l27_link_requests where request_hash = '$S1' or code_hash = '$code' or code_hash = '$S1'")"
check "The code lasts 5 minutes" '^t$' "$($P -c "select expires_at between now() + interval '4 minutes 50 seconds' and now() + interval '5 minutes' from l27_link_requests where request_hash = '$H1'")"
check "Before approval, redeem gives no account" '^$' "$(as svc "select l27_link_redeem('$S1')")"
check "The signed-in device approves the code" '^approved$' "$(as $A "select l27_link_approve('$code')")"
check "The same code can't be approved again (by anyone)" '^wrong code$' "$(as $B "select l27_link_approve('$code')")"
check "Redeem gives the approving account, once" "^$A$" "$(as svc "select l27_link_redeem('$S1')")"
check "A second redeem of the same secret gives nothing" '^$' "$(as svc "select l27_link_redeem('$S1')")"
check "The same secret can't ask for a new code" 'bad request' "$(as anon "select code from l27_link_request('$H1')")"
check "A malformed request is refused" 'bad request' "$(as anon "select code from l27_link_request('not-a-hash')")"
check "A wrong secret gives nothing" '^$' "$(as svc "select l27_link_redeem('$(secret)')")"

echo "== Expiry"
S2=$(secret); H2=$(hash $S2); c2=$(as anon "select code from l27_link_request('$H2')")
$P -c "update l27_link_requests set expires_at = now() - interval '1 second' where request_hash = '$H2'"
check "An expired code can't be approved" '^wrong code$' "$(as $A "select l27_link_approve('$c2')")"
S3=$(secret); H3=$(hash $S3); c3=$(as anon "select code from l27_link_request('$H3')"); as $A "select l27_link_approve('$c3')" >/dev/null
$P -c "update l27_link_requests set expires_at = now() - interval '1 second' where request_hash = '$H3'"
check "An approved code that expired can't be redeemed" '^$' "$(as svc "select l27_link_redeem('$S3')")"

echo "== Rate limits"
$P -c "delete from l27_link_fails" >/dev/null
for i in 1 2 3 4; do as $B "select l27_link_approve('000000')" >/dev/null; done
check "The 5th wrong code is still counted" '^wrong code$' "$(as $B "select l27_link_approve('000001')")"
S4=$(secret); c4=$(as anon "select code from l27_link_request('$(hash $S4)')")
check "After 5 wrong codes, approving is locked for 15 minutes, even with the right code" 'too many wrong codes' "$(as $B "select l27_link_approve('$c4')")"
check "The lock is per account: another account can still approve" '^approved$' "$(as $A "select l27_link_approve('$c4')")"
$P -c "update l27_link_fails set at = now() - interval '16 minutes'" >/dev/null
check "After 15 minutes the lock lifts" '^wrong code$' "$(as $B "select l27_link_approve('999999')")"
$P -c "delete from l27_link_requests" >/dev/null
for i in $(seq 1 20); do as anon "select code from l27_link_request('$(hash $(secret))')" >/dev/null; done
check "At most 20 codes wait at once: the 21st is refused" 'too many link requests' "$(as anon "select code from l27_link_request('$(hash $(secret))')")"
$P -c "update l27_link_requests set expires_at = now() - interval '1 second'" >/dev/null
check "Once they expire, new codes work again" '^[0-9]{6}$' "$(as anon "select code from l27_link_request('$(hash $(secret))')")"

echo "== Two redeems at the same moment"
S5=$(secret); c5=$(as anon "select code from l27_link_request('$(hash $S5)')"); as $A "select l27_link_approve('$c5')" >/dev/null
( $P -c "begin; set role service_role; select l27_link_redeem('$S5'); select pg_sleep(1); commit;" > /tmp/l27r1 2>&1 ) &
sleep 0.3; ( $P -c "set role service_role; select l27_link_redeem('$S5')" > /tmp/l27r2 2>&1 ) & wait
check "Exactly one of two simultaneous redeems gets the account" "^1$" "$(cat /tmp/l27r1 /tmp/l27r2 | grep -c "^$A$")"

echo "== Existing sign-in and records still work"
check "A signed-in device still reads its own records" '^3$' "$(as $A 'select count(*) from l27_docs')"
check "... and not another account's" '^0$' "$(as $B 'select count(*) from l27_docs')"
out=$(as $A "select (l27_put('tasks', 'link-test', '{\"title\":\"x\"}'::jsonb, null, gen_random_uuid(), false)).status" 2>&1)
check "A signed-in save through l27_put still works" 'applied|ok|saved|created|new' "$out"
check "Records are only the ones saved in this test" '^4$' "$($P -c 'select count(*) from l27_docs')"

echo "== Rollback"
$P -c "delete from l27_docs where id = 'link-test'" >/dev/null; D1=$(docs_sig)
out=$($P -f $L/4-rollback.sql 2>&1); check "Rollback runs" 'Linking removed' "$out"
check "Rollback leaves records as they were" "^$D1$" "$(docs_sig)"
same "Rollback leaves scheduled jobs as they were" "$J0" "$(jobs_sig)"
check "Nothing of linking is left, and the version line is gone" '^\|\|0$' "$($P -c "select coalesce(to_regproc('public.l27_link_redeem')::text, '') || '|' || coalesce(to_regclass('public.l27_link_requests')::text, '') || '|' || (select count(*) from l27_schema where version = 'v2-link')")"
check "Backups are all still there after the rollback" '^[1-9]' "$($P -c "select count(*) from l27_backups where kind = 'before-change'")"
check "Part B's version line is still there" '^[01]$' "$($P -c "select count(*) from l27_schema where version = 'v2-part-b'")"
out=$($P -v ON_ERROR_STOP=1 -f $L/2-migrate.sql 2>&1); check "The migration can be applied again after a rollback" 'Link step 2 saved' "$out"
echo "$pass passed, $fail failed"
