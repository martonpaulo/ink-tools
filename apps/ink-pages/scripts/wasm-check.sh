#!/usr/bin/env bash
# Builds note-facts, the reader and the rules in one command, for this computer and as WebAssembly,
# and compares what the two make of every sample note with scripts/wasm-compare.mjs, which also
# checks the size of the WebAssembly file (#969).
#
# It needs Linux x86_64, Node 22 or later, curl and the Swift release below: the Swift image of
# .github/workflows/validate-ink-pages-wasm.yml. The Swift SDK for WebAssembly and Binaryen, which
# brings the file under its limit, are downloaded once into the build folder, each by its SHA-256.
#
# Usage: scripts/wasm-check.sh <build folder>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"
cd "$(dirname "$0")/.."

# An SDK builds only with the compiler of its own release.
SWIFT_RELEASE=6.4.4
SDK="swift-$SWIFT_RELEASE-RELEASE_wasm"
SDK_URL="https://download.swift.org/swift-$SWIFT_RELEASE-release/wasm-sdk/swift-$SWIFT_RELEASE-RELEASE/$SDK.artifactbundle.tar.gz"
SDK_SHA256=01e9c7af493f398d545050d5279901fff0fd9f3d0bd2fb345fd5ea862063a734
BINARYEN=binaryen-version_134.a
BINARYEN_URL="https://github.com/WebAssembly/binaryen/releases/download/${BINARYEN#binaryen-}/$BINARYEN-x86_64-linux.tar.gz"
BINARYEN_SHA256=1d36402f83ccef82f7d53ed5cc4a1f55b73b4e9e141e469397cdcdc33d46f6dd
# How long one download may take.
DOWNLOAD_SECONDS=600
# What the Swift compiler writes and Binaryen would refuse without being told.
FEATURES=(--enable-bulk-memory --enable-bulk-memory-opt --enable-sign-ext --enable-nontrapping-float-to-int
  --enable-mutable-globals --enable-multivalue --enable-reference-types)
NOTES=NoteFormat/Tests/NoteFormatTests/Fixtures

usage() {
  echo "usage: scripts/wasm-check.sh <build folder>"
}

[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 1 )) && [[ -n $1 ]] || fail_usage "name the build folder"
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] \
  || die "wasm-check runs on Linux x86_64, in the Swift image of validate-ink-pages-wasm.yml"
[[ $(swift --version 2>/dev/null || true) == *"Swift version $SWIFT_RELEASE "* ]] || die "wasm-check needs Swift $SWIFT_RELEASE"
for tool in curl node; do command -v "$tool" >/dev/null || die "wasm-check needs $tool"; done

mkdir -p "$1"
scratch=$(cd "$1" && pwd)
work=$(mktemp -d "$scratch/download.XXXXXX")
trap 'rm -rf "$work"' EXIT

# $1 the address, $2 its SHA-256, $3 the file to write.
download() {
  curl -fsSL --proto '=https' --max-time "$DOWNLOAD_SECONDS" "$1" -o "$3" || die "wasm-check: $1 did not download"
  echo "$2  $3" | sha256sum -c - >/dev/null 2>&1 || die "wasm-check: $1 does not match its SHA-256"
}

# Named by version, so that a new one is never taken for the old.
sdks="$scratch/sdks-$SWIFT_RELEASE"
if [[ ! -d $sdks/$SDK.artifactbundle ]]; then
  download "$SDK_URL" "$SDK_SHA256" "$work/$SDK.artifactbundle.tar.gz"
  mkdir -p "$sdks"
  swift sdk install "$work/$SDK.artifactbundle.tar.gz" --swift-sdks-path "$sdks"
fi
optimizer="$scratch/$BINARYEN/bin/wasm-opt"
if [[ ! -x $optimizer ]]; then
  download "$BINARYEN_URL" "$BINARYEN_SHA256" "$work/binaryen.tar.gz"
  tar -C "$work" -xzf "$work/binaryen.tar.gz"
  mv "$work/$BINARYEN" "$scratch/"
fi

build=(scripts/fail-on-warnings.sh -- swift build -c release --product note-facts)
"${build[@]}" --scratch-path "$scratch/native"
native="$(swift build -c release --scratch-path "$scratch/native" --show-bin-path)/note-facts"

export INK_PAGES_WASM=1
wasm=(--scratch-path "$scratch/wasm" --swift-sdks-path "$sdks" --swift-sdk "$SDK" -Xswiftc -Osize -Xlinker -s)
"${build[@]}" "${wasm[@]}"
linked="$(swift build -c release "${wasm[@]}" --show-bin-path)/note-facts.wasm"
"$optimizer" -Oz "${FEATURES[@]}" --strip-debug --strip-producers "$linked" -o "$scratch/note-facts.wasm"

node scripts/wasm-compare.mjs "$native" "$scratch/note-facts.wasm" "$NOTES" "$NOTES/corpus"
