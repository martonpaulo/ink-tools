#!/usr/bin/env bash
# Fails when a test of a TAP report was skipped for a missing `javac`, Brave or `python3` (#1007), and
# names each one. CI installs them all, so there such a skip means a test that did not run on a green job.
# A test skipped for another reason, such as a build it needs, passes.
#
# Usage: scripts/tool-skips.sh <TAP report>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"

usage() { echo "usage: scripts/tool-skips.sh <TAP report>"; }

[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 1 )) && [[ -n $1 ]] || fail_usage "name the TAP report"
[[ -f $1 ]] || die "no TAP report at $1"

# The reasons of the tests, as `onPath`, `braveIsHere` and `python` give them.
skipped=$(grep -E '^ *ok [0-9]+ - .* # SKIP no (javac|Brave|python3) on this computer$' "$1" || true)
[[ -z $skipped ]] || die "tests skipped for a missing tool, which CI installs:
$skipped"
