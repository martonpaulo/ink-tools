#!/usr/bin/env bash
# Tests scripts/core-test.sh over a fake `swift` (#905): it passes when each run reports a test, and
# fails when a run reports none, only skipped ones, nothing or a failure. No compiler, no build.
set -euo pipefail
cd "$(dirname "$0")/.."

stub=$(mktemp -d "${TMPDIR:-/tmp}/test-core-test.XXXXXX")
trap 'rm -f "$stub/swift"; rmdir "$stub"' EXIT

# $1 the expected exit, $2 the reader's closing line, $3 the rules' closing line, $4 swift's exit.
expect() {
  printf '%s\n' '#!/usr/bin/env bash' \
    "[[ \"\$*\" == *'--package-path NoteFormat'* ]] && echo '$2' || echo '$3'" "exit ${4:-0}" >"$stub/swift"
  chmod +x "$stub/swift"
  local status=0
  PATH="$stub:$PATH" scripts/core-test.sh unused-build-folder >/dev/null 2>&1 || status=$?
  (( status == $1 )) || { echo "test-core-test: exit $status, not $1, for «$2» and «$3»" >&2; exit 1; }
}

some='Test run with 12 tests in 2 suites passed after 1 seconds.'
one='Test run with 1 test in 1 suite passed after 1 seconds.'
none='Test run with 0 tests in 0 suites passed after 0 seconds.'
expect 0 "$some" "$one"
expect 1 "$none" "$some"
expect 1 "$some" "$none"
expect 1 "$some" 'Build complete!'
expect 1 "$some" "  Test drawsAPage() skipped.
$one"
expect 1 "$some" "$some" 1
echo "test-core-test: ok" >&2
