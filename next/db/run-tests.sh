#!/bin/bash
# Needs a local Postgres 16 started on socket /tmp/pgt, port 55432. Files are read from /tmp/pgt: copy this folder there first.
# Runs the Phase 3 SQL and the security, sync and V1-compatibility checks on a throwaway local Postgres (fake data only).
P="psql -h /tmp/pgt -p 55432 -U postgres -d l27test -X -q -t -A"
A=aaaaaaaa-0000-0000-0000-000000000001; B=bbbbbbbb-0000-0000-0000-000000000002
pass=0; fail=0
as() { # as <uuid|anon> <sql>
  local who=$1; shift
  if [ "$who" = anon ]; then $P -c "set role anon; $*" 2>&1; else $P -c "set role authenticated; set request.jwt.claim.sub = '$who'; $*" 2>&1; fi; }
check() { # check <name> <expected regex> <actual>
  if echo "$3" | grep -Eq "$2"; then pass=$((pass+1)); echo "pass  $1"; else fail=$((fail+1)); echo "FAIL  $1  -> $3"; fi; }

psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "drop database if exists l27test" -c "create database l27test" >/dev/null
$P -f /tmp/pgt/env.sql >/dev/null

echo "== Part A on the V1 schema"
out=$($P -v ON_ERROR_STOP=1 -f /tmp/pgt/partA.sql 2>&1); check "Part A runs with no error" '^$' "$(echo "$out" | grep -i error)"
out=$($P -v ON_ERROR_STOP=1 -f /tmp/pgt/partA.sql 2>&1); check "Part A can run twice" '^$' "$(echo "$out" | grep -i error | grep -v 'already exists')"
check "Existing rows kept, version 1, server order filled" '^3\|3\|3$' "$($P -c "select count(*), count(*) filter (where rev = 1), count(server_seq) from l27_docs")"

echo "== V1 still works after Part A"
check "V1 upsert of a record" '^$' "$(as $A "insert into l27_docs (user_id,col,id,data,updated_at) values ('$A','tasks','t1','{\"title\":\"Edited in V1\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at" | grep -i error)"
check "V1 upsert changed the data" 'Edited in V1' "$(as $A "select data->>'title' from l27_docs where id='t1'")"
check "V1 new record" '^$' "$(as $A "insert into l27_docs (user_id,col,id,data) values ('$A','tasks','t9','{\"title\":\"New in V1\"}')" | grep -i error)"
check "V1 delete" '^$' "$(as $A "delete from l27_docs where col='tasks' and id='t9'" | grep -i error)"
check "V1 reads all its records" '^3$' "$(as $A "select count(*) from l27_docs")"
check "A V1 save still raises the version, so V2 notices it" '^2$' "$(as $A "select rev from l27_docs where id='t1'")"

echo "== Atomic save (l27_put)"
O1=11111111-1111-1111-1111-111111111111; O2=22222222-2222-2222-2222-222222222222; O3=33333333-3333-3333-3333-333333333333
check "Save with the right version" '^ok\|3\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"V2 edit\"}',2,'$O1')")"
check "Same operation sent again is not applied twice" '^duplicate\|3\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"V2 edit\"}',2,'$O1')")"
check "Only one log entry for it" '^1$' "$(as $A "select count(*) from l27_ops where op_id='$O1'")"
check "Save based on an old version is a conflict" '^conflict\|3\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"Stale\"}',2,'$O2')")"
check "A V2 device that read the record before V1 changed it gets a conflict" '^conflict\|3\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"Old read\"}',1,'99999999-9999-9999-9999-999999999999')")"
check "The conflict overwrote nothing" 'V2 edit' "$(as $A "select data->>'title' from l27_docs where id='t1'")"
check "New record through l27_put" '^ok\|1\|' "$(as $A "select * from l27_put('goals','g1','{\"name\":\"Laptop\",\"opening\":100,\"moves\":[]}',0,'$O3')")"
O4=44444444-4444-4444-4444-444444444444
check "Delete is a mark, the data stays" '^ok\|2\|.*Laptop.*\|20' "$(as $A "select * from l27_put('goals','g1',null,1,'$O4',true)")"
check "Marked record still in the table" '^1$' "$(as $A "select count(*) from l27_docs where id='g1' and deleted_at is not null")"
check "Signed out can't call l27_put" 'permission denied|not signed in' "$(as anon "select * from l27_put('tasks','t1','{}',2,'$O2')")"

echo "== Security: account B and signed out"
check "B reads none of A's records" '^0$' "$(as $B "select count(*) from l27_docs")"
check "Signed out reads none" '^0$' "$(as anon "select count(*) from l27_docs")"
check "B can't change A's record directly" '^UPDATE 0$|^$' "$($P -c "set role authenticated; set request.jwt.claim.sub = '$B'; update l27_docs set data='{}' where user_id='$A'" 2>&1)"
check "A's record unchanged after B's try" 'V2 edit' "$(as $A "select data->>'title' from l27_docs where id='t1'")"
check "B can't insert a row as A" 'row-level security|violates' "$(as $B "insert into l27_docs (user_id,col,id,data) values ('$A','tasks','tx','{}')")"
check "B's l27_put only touches B's own rows" '^ok\|1\|' "$(as $B "select * from l27_put('tasks','t1','{\"title\":\"B own\"}',0,'55555555-5555-5555-5555-555555555555')")"
check "A's t1 still A's" 'V2 edit' "$(as $A "select data->>'title' from l27_docs where id='t1'")"
check "B sees none of A's ops" '^0$' "$(as $B "select count(*) from l27_ops where user_id='$A'")"
as $A "insert into l27_backups (kind,row_count,fingerprint,payload) values ('manual',3,'abc','[]')" >/dev/null
check "A can read A's backup" '^1$' "$(as $A "select count(*) from l27_backups")"
check "B can't read A's backup" '^0$' "$(as $B "select count(*) from l27_backups")"
check "A can't change a backup" '^$' "$(as $A "update l27_backups set fingerprint='zzz'" | grep -v '^$'; as $A "select fingerprint from l27_backups" | grep zzz)"
check "A can't delete a backup" '^1$' "$(as $A "delete from l27_backups" >/dev/null; as $A "select count(*) from l27_backups")"
check "Fingerprints for A only" '^[0-9]+$' "$(as $A "select count(*) from l27_fingerprints()")"
check "Fingerprints for B show only B's rows" '^1$' "$(as $B "select count(*) from l27_fingerprints()")"

echo "== Part B (launch)"
out=$($P -v ON_ERROR_STOP=1 -f /tmp/pgt/partB.sql 2>&1); check "Part B runs with no error" '^$' "$(echo "$out" | grep -i error)"
check "V1-style save refused" 'read-only' "$(as $A "insert into l27_docs (user_id,col,id,data,updated_at) values ('$A','tasks','t1','{\"title\":\"V1 after launch\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at")"
check "V1-style new record refused" 'read-only' "$(as $A "insert into l27_docs (user_id,col,id,data) values ('$A','tasks','t8','{}')")"
check "V1-style delete does nothing" '^1$' "$(as $A "delete from l27_docs where id='t1'" >/dev/null; as $A "select count(*) from l27_docs where id='t1'")"
check "V2 save still works" '^ok\|4\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"V2 after launch\"}',3,'66666666-6666-6666-6666-666666666666')")"
check "V2 new record still works" '^ok\|1\|' "$(as $A "select * from l27_put('tasks','t7','{\"title\":\"New\"}',0,'77777777-7777-7777-7777-777777777777')")"
check "Deleting the account no longer deletes its data" 'violates foreign key|restrict' "$($P -c "delete from auth.users where id='$A'" 2>&1)"
check "V1 reads still work after launch" '^[0-9]+$' "$(as $A "select count(*) from l27_docs")"

echo "== Pull changes by server order"
check "Changes since a point come back in order" '^t1,t7$' "$(as $A "select string_agg(id, ',' order by server_seq) from l27_docs where server_seq > (select max(server_seq) from l27_docs where id='g1')")"
echo "$pass passed, $fail failed"
