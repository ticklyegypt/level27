#!/bin/bash
# Needs a local Postgres 16 started on socket /tmp/pgt, port 55432. Files are read from /tmp/pgt: copy this folder there first.
# Runs the Phase 3 SQL and the security, sync and V1-compatibility checks on a throwaway local Postgres (fake data only).
DB=$(cd "$(dirname "$0")" && pwd)
P="psql -h /tmp/pgt -p 55432 -U postgres -d l27test -X -q -t -A"
A=aaaaaaaa-0000-0000-0000-000000000001; B=bbbbbbbb-0000-0000-0000-000000000002
pass=0; fail=0
as() { # as <uuid|anon> <sql>
  local who=$1; shift
  if [ "$who" = anon ]; then $P -c "set role anon; $*" 2>&1; else $P -c "set role authenticated; set request.jwt.claim.sub = '$who'; $*" 2>&1; fi; }
svc() { $P -c "set role service_role; $*" 2>&1; }
check() { # check <name> <expected regex> <actual>
  if echo "$3" | grep -Eq "$2"; then pass=$((pass+1)); echo "pass  $1"; else fail=$((fail+1)); echo "FAIL  $1  -> $3"; fi; }

psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "drop database if exists l27test" -c "create database l27test" >/dev/null
$P -f /tmp/pgt/env.sql >/dev/null 2>&1  # the two roles exist once per server, so a re-run reports them as already there

echo "== Part A on the V1 schema"
$P -c "update l27_docs set updated_at = '2026-12-31 10:00+00'" >/dev/null
out=$($P -v ON_ERROR_STOP=1 -f $DB/phase3-part-a.sql 2>&1); check "Part A runs with no error" '^$' "$(echo "$out" | grep -i error)"
out=$($P -v ON_ERROR_STOP=1 -f $DB/phase3-part-a.sql 2>&1); check "Part A can run twice" '^$' "$(echo "$out" | grep -i error)"
check "The database version is recorded once, even after two runs" '^1$' "$($P -c "select count(*) from l27_schema where version='v2-part-a'")"
check "Devices can read the database version but not change it" '^1 permission denied' "$(echo $(as $A "select count(*) from l27_schema") $(as $A "delete from l27_schema" | grep -o 'permission denied'))"
check "Part A leaves every record's data and last-changed time as it was" '^3$' "$($P -c "select count(*) from l27_docs where updated_at = '2026-12-31 10:00+00'")"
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
check "The conflict is saved on the server with both versions" '^1\|Stale\|V2 edit$' "$(as $A "select count(*), max(device_data->>'title'), max(server_data->>'title') from l27_conflicts where op_id='$O2'")"
as $A "select * from l27_put('tasks','t1','{\"title\":\"Stale\"}',2,'$O2')" >/dev/null
check "The same conflicting change sent again is saved once" '^1$' "$(as $A "select count(*) from l27_conflicts where op_id='$O2'")"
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
check "B sees none of A's conflicts" '^0$' "$(as $B "select count(*) from l27_conflicts")"
check "A device can't write a backup itself" 'permission denied|row-level security' "$(as $A "insert into l27_backups (user_id,kind,row_count,fingerprint,payload) values ('$A','manual',3,'abc','[]')")"
check "A asks the server for a backup of A's real records" '^[0-9a-f-]{36}$' "$(as $A "select l27_backup_now('manual')")"
check "Signed out can't ask for a backup" 'permission denied|not signed in' "$(as anon "select l27_backup_now('manual')")"
check "The backup matches the database record by record" '^t$' "$(as $A "select (select count(*) from l27_fingerprints()) = (select count(*) from l27_fingerprints() f join (select e from l27_backups, jsonb_array_elements(payload) e where kind='manual') b on b.e->>'col' = f.col and b.e->>'id' = f.id and encode(sha256(convert_to((b.e->'data')::text,'UTF8')),'hex') = f.sha256)")"
check "A can read A's backup" '^1$' "$(as $A "select count(*) from l27_backups")"
check "B can't read A's backup" '^0$' "$(as $B "select count(*) from l27_backups")"
check "A can't change a backup" '^permission denied 1$' "$(echo $(as $A "update l27_backups set fingerprint='zzz'" | grep -o 'permission denied') $(as $A "select count(*) from l27_backups where fingerprint <> 'zzz'"))"
check "A can't delete a backup" '^1$' "$(as $A "delete from l27_backups" >/dev/null; as $A "select count(*) from l27_backups")"
check "Fingerprints for A only" '^[0-9]+$' "$(as $A "select count(*) from l27_fingerprints()")"
check "Fingerprints for B show only B's rows" '^1$' "$(as $B "select count(*) from l27_fingerprints()")"

echo "== Device linking, approved on a signed-in device"
S1=$(openssl rand -hex 32); H1=$(printf %s "$S1" | sha256sum | cut -d' ' -f1)
C1=$(as anon "select code from l27_link_request('$H1')")
check "A new, signed-out device gets a 6-digit code" '^[0-9]{6}$' "$C1"
check "The code lasts 5 minutes" '^t$' "$($P -c "select bool_and(expires_at between now() + interval '4 minutes' and now() + interval '5 minutes 1 second') from l27_link_requests")"
check "Only fingerprints are stored, never the code or the secret" '^0\|0$' "$($P -c "select count(*) filter (where code_hash='$C1' or request_hash='$S1'), count(*) filter (where code_hash like '%$C1%' and length(code_hash) <> 64) from l27_link_requests")"
check "A badly formed request is refused" 'bad request' "$(as anon "select * from l27_link_request('not-a-fingerprint')")"
check "The same request can't be made twice" 'bad request' "$(as anon "select * from l27_link_request('$H1')")"
check "Devices can't read link requests, signed in or out" '^0 0$' "$(echo $(as $A "select count(*) from l27_link_requests") $(as anon "select count(*) from l27_link_requests"))"
check "The new device can't sign in before approval" '^$' "$(svc "select l27_link_redeem('$S1')")"
check "Signed out can't approve a code" 'permission denied|not signed in' "$(as anon "select l27_link_approve('$C1')")"
check "Your signed-in device approves the code" '^approved$' "$(as $A "select l27_link_approve('$C1')")"
check "An approved code can't be approved again" '^wrong code$' "$(as $B "select l27_link_approve('$C1')")"
check "Only the server function can finish the link" 'permission denied' "$(as $A "select l27_link_redeem('$S1')"; as anon "select l27_link_redeem('$S1')")"
check "The server function gets the approving account, once" "^$A\$" "$(svc "select l27_link_redeem('$S1')")"
check "The same link can't be used again" '^$' "$(svc "select l27_link_redeem('$S1')")"
S2=$(openssl rand -hex 32); H2=$(printf %s "$S2" | sha256sum | cut -d' ' -f1); C2=$(as anon "select code from l27_link_request('$H2')")
$P -c "update l27_link_requests set expires_at = now() - interval '1 second' where request_hash='$H2'" >/dev/null
check "A code that ran out can't be approved" '^wrong code$' "$(as $A "select l27_link_approve('$C2')")"
check "A link that ran out can't be used, even if approved" '^$' "$($P -c "update l27_link_requests set approved_by='$A' where request_hash='$H2'" >/dev/null; svc "select l27_link_redeem('$S2')")"
S3=$(openssl rand -hex 32); H3=$(printf %s "$S3" | sha256sum | cut -d' ' -f1); C3=$(as anon "select code from l27_link_request('$H3')")
W=$( [ "$C3" = "000000" ] && echo 000001 || echo 000000 )
for k in 1 2 3; do as $B "select l27_link_approve('$W')" >/dev/null; done
check "Wrong codes are counted, a code already used included" '^4$' "$($P -c "select count(*) from l27_link_fails where user_id='$B'")"
as $B "select l27_link_approve('$W')" >/dev/null; as $B "select l27_link_approve('$W')" >/dev/null
check "After 5 wrong codes, even the right one waits 15 minutes" 'too many wrong codes' "$(as $B "select l27_link_approve('$C3')")"
check "That lock doesn't stop your own account" '^approved$' "$(as $A "select l27_link_approve('$C3')")"
$P -c "delete from l27_link_requests" >/dev/null
for k in $(seq 1 20); do as anon "select code from l27_link_request('$(openssl rand -hex 32)')" >/dev/null; done
check "More than 20 open requests at once are refused" 'too many link requests' "$(as anon "select * from l27_link_request('$(openssl rand -hex 32)')")"
$P -c "update l27_link_requests set expires_at = now() - interval '1 second'" >/dev/null
check "Requests that ran out stop blocking new ones" '^[0-9]{6}$' "$(as anon "select code from l27_link_request('$(openssl rand -hex 32)')")"
check "Devices can't write or read the wrong-code log" 'row-level security|violates|permission denied|^0$' "$(as anon "insert into l27_link_fails (user_id) values ('$A')"; as $A "select count(*) from l27_link_fails")"

echo "== Server backups and history"
check "Devices can't run the nightly backup" 'permission denied' "$(as $A "select l27_backup_nightly()"; as anon "select l27_backup_nightly()")"
check "The nightly backup makes one backup for each account" '^2$' "$($P -c "select l27_backup_nightly()")"
check "Each account's nightly backup holds only its own records" '^t$' "$(as $B "select bool_and(e->>'id' = 't1') from l27_backups, jsonb_array_elements(payload) e where kind='daily'")"
$P -c "insert into l27_backups (user_id,kind,created_at,row_count,fingerprint,payload) select '$A','daily',now() - (g || ' days')::interval,0,'x','[]' from generate_series(1,40) g" >/dev/null
$P -c "select l27_backup_nightly()" >/dev/null
check "Only the last 30 daily backups are kept" '^30$' "$($P -c "select count(*) from l27_backups where user_id='$A' and kind='daily'")"
check "Manual backups are never removed" '^1$' "$($P -c "select count(*) from l27_backups where user_id='$A' and kind='manual'")"
$P -c "insert into l27_ops (user_id,op_id,col,id,rev,applied_at) values ('$A',gen_random_uuid(),'tasks','old',1,now() - interval '200 days'), ('$A',gen_random_uuid(),'tasks','recent',1,now() - interval '10 days')" >/dev/null
$P -c "insert into l27_conflicts (user_id,col,id,device_base_rev,created_at,resolved_at,resolution) values ('$A','tasks','oldsorted',1,now() - interval '2 years',now() - interval '400 days','server'), ('$A','tasks','oldopen',1,now() - interval '2 years',null,null)" >/dev/null
D0=$($P -c "select count(*) from l27_docs")
check "Devices can't run the history tidy" 'permission denied' "$(as $A "select l27_history_tidy()")"
$P -c "select l27_history_tidy()" >/dev/null
check "Changes older than 180 days are saved in a history backup first" '^1$' "$(as $A "select count(*) from l27_backups, jsonb_array_elements(payload->'ops') e where kind='history' and e->>'id'='old'")"
check "Then they leave the change log, and recent ones stay" '^0 1$' "$(echo $($P -c "select count(*) from l27_ops where id='old'") $($P -c "select count(*) from l27_ops where id='recent'"))"
check "A conflict sorted over a year ago is saved, then removed" '^1 0$' "$(echo $(as $A "select count(*) from l27_backups, jsonb_array_elements(payload->'conflicts') e where kind='history' and e->>'id'='oldsorted'") $($P -c "select count(*) from l27_conflicts where id='oldsorted'"))"
check "An unsorted conflict is never removed, however old" '^1$' "$($P -c "select count(*) from l27_conflicts where id='oldopen'")"
check "No record is ever removed by the tidy" '^t$' "$($P -c "select count(*) = $D0 from l27_docs")"
check "You can read and export your history backups" '^1$' "$(as $A "select count(*) from l27_backups where kind='history'")"
check "B can't read A's history" '^0$' "$(as $B "select count(*) from l27_backups where kind='history'")"

echo "== Part B (launch)"
$P -c "select l27_backup_make('$A','before-change')" >/dev/null  # Part B now refuses to run without a fresh backup
out=$($P -v ON_ERROR_STOP=1 -f $DB/phase3-part-b.sql 2>&1); check "Part B runs with no error" '^$' "$(echo "$out" | grep -i error)"
check "V1-style save refused" 'read-only|permission denied' "$(as $A "insert into l27_docs (user_id,col,id,data,updated_at) values ('$A','tasks','t1','{\"title\":\"V1 after launch\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at")"
check "V1-style new record refused" 'read-only|permission denied' "$(as $A "insert into l27_docs (user_id,col,id,data) values ('$A','tasks','t8','{}')")"
check "V1-style delete does nothing" '^1$' "$(as $A "delete from l27_docs where id='t1'" >/dev/null; as $A "select count(*) from l27_docs where id='t1'")"
check "V2 save still works" '^ok\|4\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"V2 after launch\"}',3,'66666666-6666-6666-6666-666666666666')")"
check "V2 new record still works" '^ok\|1\|' "$(as $A "select * from l27_put('tasks','t7','{\"title\":\"New\"}',0,'77777777-7777-7777-7777-777777777777')")"
check "An old copy that sends a version number still can't write" 'permission denied' "$(as $A "update l27_docs set data='{\"title\":\"Forged\"}', rev=rev+1 where id='t1'")"
check "A conflict is still saved after launch" '^conflict\|4\|' "$(as $A "select * from l27_put('tasks','t1','{\"title\":\"Late\"}',3,'88888888-8888-8888-8888-888888888888')")"
check "A device can't write a record with another account's id" 'permission denied' "$(as $B "insert into l27_docs (user_id,col,id,data,rev) values ('$A','tasks','tz','{}',1)")"
check "A device can't delete a record directly" 'permission denied' "$(as $A "delete from l27_docs where id='t7'")"
check "A save that claims a newer version than the server's is a conflict" '^conflict\|' "$(as $A "select * from l27_put('tasks','t7','{\"title\":\"Jump\"}',9,'99999999-0000-0000-0000-000000000009')")"
check "Even a server-side edit that skips the version is refused" 'read-only' "$($P -c "update l27_docs set data='{\"title\":\"Dashboard\"}' where id='t7'" 2>&1)"
check "A device can't write a backup after launch" 'permission denied' "$(as $A "insert into l27_backups (user_id,kind,row_count,fingerprint,payload) values ('$A','manual',0,'x','[]')")"
check "Devices can't add to the change log by hand" 'permission denied' "$(as $A "insert into l27_ops (op_id,col,id,rev) values (gen_random_uuid(),'tasks','t1',9)")"
check "You can still mark a conflict as sorted" '^server$' "$(as $A "update l27_conflicts set resolution='server', resolved_at=now() where op_id='88888888-8888-8888-8888-888888888888' returning resolution")"
check "Deleting the account no longer deletes its data" 'violates foreign key|restrict' "$($P -c "delete from auth.users where id='$A'" 2>&1)"
check "Part B is recorded in the database version log" '^v2-part-a,v2-part-b$' "$(as $A "select string_agg(version, ',' order by version) from l27_schema")"
check "V1 reads still work after launch" '^[0-9]+$' "$(as $A "select count(*) from l27_docs")"

echo "== Pull changes by server order"
check "Changes since a point come back in order" '^t1,t7$' "$(as $A "select string_agg(id, ',' order by server_seq) from l27_docs where server_seq > (select max(server_seq) from l27_docs where id='g1')")"
echo "== Rollback of Part B"
out=$($P -v ON_ERROR_STOP=1 -f $DB/phase3-rollback-b.sql 2>&1); check "Rollback runs with no error" '^$' "$(echo "$out" | grep -i error)"
check "After rollback a V1-style save works again" '^$' "$(as $A "insert into l27_docs (user_id,col,id,data,updated_at) values ('$A','tasks','t1','{\"title\":\"V1 again\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at" | grep -i error)"
check "After rollback no record was lost" '^t$' "$(as $A "select count(*) >= 5 from l27_docs")"
check "After rollback the version log shows Part A only" '^v2-part-a$' "$(as $A "select string_agg(version, ',') from l27_schema")"
check "After rollback deleting the account still doesn't delete data" 'violates foreign key|restrict' "$($P -c "delete from auth.users where id='$A'" 2>&1)"
echo "== Rollback of Part A"
out=$($P -v ON_ERROR_STOP=1 -f $DB/phase3-rollback-a.sql 2>&1); check "Rollback A runs with no error" '^$' "$(echo "$out" | grep -i error)"
check "After rollback A the nightly backup job is gone" 'does not exist' "$($P -c "select l27_backup_nightly()" 2>&1)"
check "After rollback A a V1-style save works" '^$' "$(as $A "insert into l27_docs (user_id,col,id,data,updated_at) values ('$A','tasks','t1','{\"title\":\"V1 only\"}',now()) on conflict (user_id,col,id) do update set data=excluded.data, updated_at=excluded.updated_at" | grep -i error)"
check "After rollback A every record, backup and conflict is still there" '^t t t$' "$(echo $(as $A "select count(*) >= 5 from l27_docs") $(as $A "select count(*) >= 31 from l27_backups") $(as $A "select count(*) >= 2 from l27_conflicts"))"
echo "$pass passed, $fail failed"
