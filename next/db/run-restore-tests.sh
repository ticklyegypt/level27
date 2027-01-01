#!/bin/bash
# Tests the two restore steps (live/restore-1-preview.sql, live/restore-2-selected.sql) on a stand-in Postgres copy
# with Part A and fake records only. Needs the stand-in database l27live (see run-tests.sh).
P="psql -h /tmp/pgt -p 55432 -U postgres -X -q -A -t -F |"; L=$(dirname "$0")/live; pass=0; fail=0
ck() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
$P -d postgres -c "drop database if exists l27rest" -c "create database l27rest template l27live" >/dev/null 2>&1
U=$($P -d l27rest -c "select user_id from l27_docs limit 1"); N0=$($P -d l27rest -c "select count(*) from l27_docs")
$P -d l27rest -c "select l27_backup_make('$U','manual')" >/dev/null; sleep 1
G4=$($P -d l27rest -c "select col||'/'||id from l27_docs where col='goals' order by id offset 3 limit 1"); G5=$($P -d l27rest -c "select col||'/'||id from l27_docs where col='goals' order by id offset 4 limit 1")
$P -d l27rest -c "delete from l27_docs where col||'/'||id='$G4'; update l27_docs set data = data || '{\"damaged\":true}' where col||'/'||id='$G5'; insert into l27_docs(user_id,col,id,data) values ('$U','tasks','zz-new','{\"title\":\"new\"}')" >/dev/null
pv() { $P -d l27rest -f $L/restore-1-preview.sql | awk -F'|' -v r="$1" '$1==r{print $2}'; }
ck "preview: a deleted record shows as missing" "$(pv $G4)" "missing here"
ck "preview: a record changed after the backup is flagged" "$(pv $G5)" "changed here after the backup"
ck "preview: a record made after the backup is kept" "$(pv tasks/zz-new)" "only here, kept"
ck "preview changes nothing" "$($P -d l27rest -c "select count(*) from l27_docs")" "$N0"
pick() { sed "0,/array\['PUT\/PICKS'\];/s##array[$1];#; s#v_replace_newer text\[\] := array\[\]::text\[\]#v_replace_newer text[] := array[$2]::text[]#" $L/restore-2-selected.sql > /tmp/r2.sql; $P -d l27rest -f /tmp/r2.sql 2>&1; }
out=$(pick "'$G4','$G5'" "")
ck "restore: the missing record is put back" "$(echo "$out" | awk -F'|' -v r=$G4 '$1==r{print $2}')" "restored"
ck "restore: the newer change is not replaced unless ticked" "$(echo "$out" | awk -F'|' -v r=$G5 '$1==r{print $2}')" "skipped: changed here after the backup"
ck "restore: a fresh backup was made first" "$($P -d l27rest -c "select count(*) from l27_backups where kind='before-change'")" "1"
ck "restore: the newer record still has its change" "$($P -d l27rest -c "select data->>'damaged' from l27_docs where col||'/'||id='$G5'")" "true"
out=$(pick "'$G5'" "'$G5'")
ck "restore: a ticked newer record is replaced" "$(echo "$out" | awk -F'|' -v r=$G5 '$1==r{print $2}')" "restored"
ck "restore: it now matches the backup" "$($P -d l27rest -c "select coalesce(data->>'damaged','gone') from l27_docs where col||'/'||id='$G5'")" "gone"
ck "restore never deletes: the new record is still there" "$($P -d l27rest -c "select count(*) from l27_docs where id='zz-new'")" "1"
ck "restore: step 1 now shows nothing left to put back" "$($P -d l27rest -f $L/restore-1-preview.sql | awk -F'|' '$2!="same" && $2!="only here, kept"' | wc -l)" "0"
out=$($P -d l27rest -f $L/restore-2-selected.sql 2>&1)
ck "restore refuses to run with no picks" "$(echo "$out" | grep -c 'STOPPED: no records picked')" "1"
B=$($P -d l27rest -c "select count(*) from l27_backups"); sed "0,/array\['PUT\/PICKS'\];/s##array['$G5'];#; s/if n_bad > 0 or/if true or/" $L/restore-2-selected.sql > /tmp/r3.sql; $P -d l27rest -f /tmp/r3.sql >/dev/null 2>&1
ck "a failed check undoes everything, the fresh backup too" "$($P -d l27rest -c "select count(*) from l27_backups")" "$B"
echo; echo "$pass of $((pass+fail)) passed"; [ $fail = 0 ]
