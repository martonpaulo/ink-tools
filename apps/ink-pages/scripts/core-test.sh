#!/usr/bin/env bash
# Runs the NoteFormat tests, then the rule tests of InkPagesKit, with the app left out of the package
# (INK_PAGES_CORE_ONLY, Package.swift): no window, no macOS framework, on the Mac and on Linux (#905).
# A run in which no test ran fails: an empty or renamed test target would otherwise pass. A skipped
# test, as a drawing on Linux, counts apart and is named in the run's own lines.
#
# Usage: scripts/core-test.sh <build folder>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"
cd "$(dirname "$0")/.."

usage() {
  echo "usage: scripts/core-test.sh <build folder>"
}

[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 1 )) && [[ -n $1 ]] || fail_usage "name the build folder"
scratch=$1
export INK_PAGES_CORE_ONLY=1

log=$(mktemp "${TMPDIR:-/tmp}/core-test.XXXXXX")
trap 'rm -f "$log"' EXIT

# $1 the module under test, then the `swift test` options that select it.
run() {
  local module=$1 tests skipped
  shift
  scripts/fail-on-warnings.sh -- swift test "$@" 2>&1 | tee "$log"
  # Swift Testing's closing line, «Test run with 247 tests in 24 suites passed after 2 seconds.»
  tests=$(sed -n 's/.*Test run with \([0-9]*\) tests\{0,1\} .*/\1/p' "$log" | tail -1)
  # «Test everyDrawingCallIsRefused() skipped.», one line for each; the closing line counts them too.
  skipped=$(sed -n '/ Test [^ ].*) skipped/p' "$log" | wc -l)
  (( ${tests:-0} - skipped > 0 )) || die "core-test: the $module run reported no test"
  echo "core-test: $module ran $(( tests - skipped )) tests, $(( skipped )) skipped"
}

run NoteFormat --package-path NoteFormat --scratch-path "$scratch/NoteFormat"
run InkPagesKit --scratch-path "$scratch/InkPagesKit"
