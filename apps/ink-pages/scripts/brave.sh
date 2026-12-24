#!/usr/bin/env bash
# Installs the one Brave that draws the approved pictures of the extension's main screens (#885), from
# Brave's own apt repository, in the Swift image of validate-ink-pages-wasm.yml. The same version on
# every computer gives the same pixels; extension/test/renders.mjs --check refuses to compare with another.
#
# It needs root, apt and curl: run it only in that image or another throwaway Ubuntu.
#
# Usage: scripts/brave.sh
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/cli.sh"

REPOSITORY=https://brave-browser-apt-release.s3.brave.com
KEYRING_URL=$REPOSITORY/brave-browser-archive-keyring.gpg
KEYRING_SHA256=c85e85aa3d1783ffaa649ee8dbbc22af7f87192d304602d37e3018226b394788
KEYRING=/usr/share/keyrings/brave-browser-archive-keyring.gpg
SOURCES=/etc/apt/sources.list.d/brave-browser-release.list
PINNED=extension/test/approved/approved.json

usage() { echo "usage: scripts/brave.sh"; }
(( $# == 0 )) || [[ $1 != --help ]] || { usage; exit 0; }
(( $# == 0 )) || fail_usage "it takes no argument"
(( EUID == 0 )) || die "scripts/brave.sh installs a package: run it as root in a throwaway image"
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"brave": *"\([0-9.]*\)".*/\1/p' "$PINNED")
[[ -n $version ]] || die "$PINNED names no Brave version"

curl -fsSL --proto '=https' "$KEYRING_URL" -o "$KEYRING" || die "$KEYRING_URL did not download"
echo "$KEYRING_SHA256  $KEYRING" | sha256sum -c - >/dev/null 2>&1 || die "$KEYRING_URL does not match its SHA-256"
echo "deb [signed-by=$KEYRING] $REPOSITORY/ stable main" > "$SOURCES"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "brave-browser=$version"
brave-browser --version
