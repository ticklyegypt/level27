#!/bin/bash
# Runs the V2 sync engine tests against a local stand-in Postgres, on fresh databases with fake accounts only:
# once with Part A (today) and once with Part A + Part B (launch day). Needs: npm i fake-indexeddb pg
set -e
P="psql -h /tmp/pgt -p 55432 -U postgres -X -q -t -A"; DB=$(dirname "$0")/../../db
for name in l27sync l27syncb; do
  psql -h /tmp/pgt -p 55432 -U postgres -X -q -c "drop database if exists $name" -c "create database $name" >/dev/null 2>&1
  $P -d $name -f /tmp/pgt/env.sql >/dev/null 2>&1 || true
  $P -d $name -c "delete from l27_docs" >/dev/null
  $P -d $name -v ON_ERROR_STOP=1 -f $DB/phase3-part-a.sql >/dev/null 2>&1
  [ $name = l27syncb ] && $P -d $name -c "select l27_backup_make(gen_random_uuid(),'before-change')" >/dev/null
  [ $name = l27syncb ] && $P -d $name -v ON_ERROR_STOP=1 -f $DB/phase3-part-b.sql >/dev/null 2>&1
  echo "== $name"; node $(dirname "$0")/sync.test.mjs $name | tail -1
done
echo "== device linking (l27syncb)"; L27_DB=l27syncb node --test $(dirname "$0")/link.test.mjs 2>&1 | grep -E "^# (pass|fail)" | tr "\n" " "; echo
