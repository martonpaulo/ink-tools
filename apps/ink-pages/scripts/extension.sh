#!/usr/bin/env bash
# Builds the browser extension of Ink Pages into one folder that Brave loads (#970): the page of
# extension/ and the reader as WebAssembly.
#
# What it needs and downloads: scripts/lib/wasm.sh.
#
# Usage: scripts/extension.sh <build folder> <extension folder>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"
. "$(dirname "${BASH_SOURCE[0]}")/lib/wasm.sh"
cd "$(dirname "$0")/.."

usage() { echo "usage: scripts/extension.sh <build folder> <extension folder>"; }
[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 2 )) && [[ -n $1 && -n $2 ]] || fail_usage "name the build folder and the extension folder"
wasm_tools "$1"

wasm_build page-reader "$scratch/page-reader.wasm"
mkdir -p "$2"
# A file the page no longer has must not stay in the folder.
find "$2" -mindepth 1 -delete
cp extension/*.html extension/*.css extension/*.js extension/manifest.json "$2/"
mkdir "$2/icons"
cp extension/icons/*.png "$2/icons/"
cp "$scratch/page-reader.wasm" "$2/"
echo "extension: load the folder $(cd "$2" && pwd)"
