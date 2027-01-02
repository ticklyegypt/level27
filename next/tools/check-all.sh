#!/bin/bash
# Runs every automatic check on this computer in one go and prints one summary. Made-up data only.
# Needs: node_modules with jsdom, fake-indexeddb and pg in next/ (or NODE_PATH), and the stand-in Postgres (PGHOST/PGPORT).
cd "$(dirname "$0")/.."
ok=0; sum=""
run(){ local name=$1; shift; if out=$("$@" 2>&1); then sum+="pass  $name\n"; else sum+="FAIL  $name\n"; ok=1; echo "$out" | tail -20; fi; }
run "app checks" node --test test/app/*.test.mjs
run "sync and linking" bash -c 'set -o pipefail; bash test/sync/run.sh | tee /dev/stderr | { ! grep -qE "[1-9][0-9]* failed|# fail [1-9]"; }'
run "backup lock" node test/backup/crypt.test.mjs test/fixtures/madeup-backup.json
run "privacy check" node tools/privacy-check.mjs "$(git merge-base origin/main HEAD)" HEAD
printf "$sum"; exit $ok
