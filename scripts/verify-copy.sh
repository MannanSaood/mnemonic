#!/usr/bin/env bash
# Verify staged lessons in the clean build copy: check, tests and typecheck side by side, then a
# full build. Usage: scripts/verify-copy.sh   (stage lessons first with scripts/batch.mjs stage)
cd "$(dirname "$0")/../../mnemonic-ci" || exit 1
log=$(mktemp -d)
node scripts/gen-registry.mjs
node --experimental-strip-types --no-warnings scripts/check.ts > "$log/check" 2>&1 & c=$!
# Three test processes at a time: one per core ran the machine out of memory while authors were working.
node --experimental-strip-types --no-warnings --test --test-concurrency=3 "tests/*.test.ts" > "$log/test" 2>&1 & t=$!
npx tsc --noEmit > "$log/types" 2>&1 & y=$!
wait $c; rc=$?; wait $t; rt=$?; wait $y; ry=$?
echo "check=$rc ok=$(grep -c '^ok' "$log/check") test=$rt $(grep -E '^# (pass|fail)' "$log/test" | tr '\n' ' ') types=$ry"
grep -A1 '^FAIL' "$log/check" | head -20
grep -E '^not ok|^    not ok' "$log/test" | head
grep 'error TS' "$log/types" | head
[ $((rc + rt + ry)) -eq 0 ] || exit 1
NODE_OPTIONS=--max-old-space-size=4096 npm run build > "$log/build" 2>&1; rb=$?
echo "build=$rb $(grep -oE 'Indexed [0-9]+ pages' "$log/build")"
[ $rb -eq 0 ] || { grep -iE 'error|failed' "$log/build" | head; exit 1; }
