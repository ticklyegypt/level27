#!/bin/sh
# Git pre-push hook: runs the privacy check on every commit being pushed. Install with:
#   cp next/tools/pre-push.sh .git/hooks/pre-push && chmod +x .git/hooks/pre-push
z=0000000000000000000000000000000000000000
while read local_ref local_sha remote_ref remote_sha; do
  [ "$local_sha" = "$z" ] && continue
  if [ "$remote_sha" = "$z" ]; then base=$(git merge-base "$local_sha" main 2>/dev/null || git rev-list --max-parents=0 "$local_sha" | tail -1); else base=$remote_sha; fi
  node "$(git rev-parse --show-toplevel)/next/tools/privacy-check.mjs" "$base" "$local_sha" || exit 1
done
exit 0
