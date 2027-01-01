#!/usr/bin/env bash
# Builds note-facts, the reader and the rules in one command, for this computer and as WebAssembly,
# and compares what the two make of every sample note with scripts/wasm-compare.mjs, which also
# checks the size of the WebAssembly file (#969), as scripts/lib/wasm-size.mjs checks page-reader's (#340). Then builds the browser extension with
# scripts/extension.sh and compares what its own calls give with the same native results (#970).
# In CI (CI=true), which installs `javac` and Brave first, a test skipped for a missing one fails the
# check, by scripts/tool-skips.sh over the tests' TAP report (#1007).
#
# It needs Node 22 or later, and what scripts/lib/wasm.sh needs and downloads.
#
# Usage: scripts/wasm-check.sh <build folder>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"
. "$(dirname "${BASH_SOURCE[0]}")/lib/wasm.sh"
cd "$(dirname "$0")/.."

NOTES=NoteFormat/Tests/NoteFormatTests/Fixtures

usage() { echo "usage: scripts/wasm-check.sh <build folder>"; }

[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 1 )) && [[ -n $1 ]] || fail_usage "name the build folder"
command -v node >/dev/null || die "wasm-check needs Node 22 or later"
wasm_tools "$1"

# With Swift's own libraries inside, as the compiler may be the one of CI's image, whose libraries this computer lacks
# (#1046).
build=(-c release --static-swift-stdlib --scratch-path "$scratch/native")
scripts/fail-on-warnings.sh -- swift build --product note-facts "${build[@]}"
native="$(swift build "${build[@]}" --show-bin-path)/note-facts"
wasm_build note-facts "$scratch/note-facts.wasm"
node scripts/wasm-compare.mjs "$native" "$scratch/note-facts.wasm" "$scratch/facts" "$NOTES" "$NOTES/corpus"

scripts/extension.sh "$scratch" "$scratch/extension"
# The reader the extension ships keeps the same budget as note-facts (#340). Its test runs here and not in `make
# validate`, which CI runs in the Swift image, where no Node is.
node --test scripts/lib/wasm-size.test.mjs
node scripts/lib/wasm-size.mjs "$scratch/extension/page-reader.wasm"
# The plain shell, the second adapter of the page (#997): a note opens with no extension.
scripts/extension.sh "$scratch" "$scratch/plain" plain
# At most TEST_FILES files at once: each may hold a Brave, and a computer gives only a few places (#1049). More files
# would wait for one inside their own time limits.
TEST_FILES=4
spare=$(( $(nproc) > 1 ? $(nproc) - 1 : 1 )) # Node's own number: one thread stays free, or a Brave stops answering
at_once=$(( spare > TEST_FILES ? TEST_FILES : spare ))
INK_PAGES_PLAIN="$scratch/plain" INK_PAGES_EXTENSION="$scratch/extension" INK_PAGES_FACTS="$scratch/facts" node --test \
  --test-concurrency="$at_once" \
  --test-reporter=spec --test-reporter-destination=stdout --test-reporter=tap --test-reporter-destination="$scratch/tests.tap" \
  extension/test/*.test.mjs
[[ ${CI:-} != true ]] || scripts/tool-skips.sh "$scratch/tests.tap"
