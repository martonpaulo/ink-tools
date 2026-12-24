#!/usr/bin/env bash
# Builds the browser extension of Ink Pages into one folder that Brave loads (#970): the page of
# extension/ and the reader as WebAssembly.
#
# What it needs and downloads: scripts/lib/wasm.sh.
#
# Usage: scripts/extension.sh <build folder> <extension folder> [<shell>]
# The shell is the adapter folder of extension/shells/ that the page loads (#997): `extension` by default, the
# published one; `plain` opens a note with no extension, for tests. Its files go flat into the folder, as the
# package check wants, with their `../../` imports of the page made `./`.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"
. "$(dirname "${BASH_SOURCE[0]}")/lib/wasm.sh"
cd "$(dirname "$0")/.."

usage() { echo "usage: scripts/extension.sh <build folder> <extension folder> [<shell>]"; }
[[ ${1:-} != --help ]] || { usage; exit 0; }
(( $# == 2 || $# == 3 )) && [[ -n $1 && -n $2 ]] || fail_usage "name the build folder and the extension folder"
wasm_tools "$1"

wasm_build page-reader "$scratch/page-reader.wasm"
mkdir -p "$2"
# A file the page no longer has must not stay in the folder.
find "$2" -mindepth 1 -delete
shell=${3:-extension}
[[ -d extension/shells/$shell ]] || die "no shell named $shell in extension/shells"
cp extension/*.html extension/*.css extension/*.js "$2/"
for file in extension/shells/"$shell"/*.js; do
  sed "s#'\.\./\.\./#'./#g" "$file" > "$2/$(basename "$file")"
done
[[ ! -f extension/shells/$shell/manifest.json ]] || cp extension/shells/"$shell"/manifest.json "$2/"
mkdir "$2/icons"
cp extension/icons/*.png "$2/icons/"
cp "$scratch/page-reader.wasm" "$2/"
echo "extension: load the folder $(cd "$2" && pwd)"
