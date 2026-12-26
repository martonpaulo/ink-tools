#!/usr/bin/env bash
# Tests scripts/tool-skips.sh over small TAP reports (#1007): it fails on a test skipped for a missing
# `javac`, Brave or `python3`, at any depth, and passes on a run, a failure's report and other skips.
set -euo pipefail
cd "$(dirname "$0")/.."

report=$(mktemp "${TMPDIR:-/tmp}/test-tool-skips.XXXXXX")
trap 'rm -f "$report"' EXIT

# $1 the expected exit, $2 the report.
expect() {
  printf '%s\n' 'TAP version 13' "$2" >"$report"
  local status=0
  scripts/tool-skips.sh "$report" >/dev/null 2>&1 || status=$?
  (( status == $1 )) || { echo "test-tool-skips: exit $status, not $1, for «$2»" >&2; exit 1; }
}

expect 0 'ok 1 - reads a note'
expect 0 'ok 1 - opens the plain page # SKIP no plain build: scripts/extension.sh <build> <folder> plain'
expect 0 'ok 1 - in Brave: pairs # SKIP no build: make extension'
expect 0 'not ok 1 - in Brave: pairs'
expect 1 'ok 14 - in Brave: pairs, pulls and sends (\#448) # SKIP no Brave on this computer'
expect 1 'ok 3 - pairs with the Java stand-in # SKIP no javac on this computer'
expect 1 'ok 4 - Save Backups writes a ZIP # SKIP no python3 on this computer'
expect 1 '    ok 2 - a nested test # SKIP no javac on this computer'
expect 1 "ok 1 - reads a note
ok 2 - in Brave: opens # SKIP no Brave on this computer"
echo "test-tool-skips: ok" >&2
