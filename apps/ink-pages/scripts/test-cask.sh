#!/usr/bin/env bash
# Checks scripts/cask.sh (#445): the cask carries the release's version, sha256 and asset, the
# bundle values of Support/Info.plist, and refuses a bad version or sha256; `brew style` reads it
# when Homebrew is installed. Then scripts/cask-tap.sh (#931), in a throwaway tap: it renames the
# earlier cask and keeps every other rename.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "test-cask: $1" >&2; exit 1; }
SHA=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/Casks"
cask="$work/Casks/ink-pages.rb"
scripts/cask.sh --version 1.2.3 --sha256 "$SHA" > "$cask"

identifier=$(python3 -c 'import plistlib,sys; print(plistlib.load(open(sys.argv[1],"rb"))["CFBundleIdentifier"])' Support/Info.plist)
for line in \
  'cask "ink-pages" do' \
  '  version "1.2.3"' \
  "  sha256 \"$SHA\"" \
  '  url "https://github.com/martonpaulo/ink-tools/releases/download/ink-pages-v#{version}/Ink-Pages-#{version}.zip"' \
  '  depends_on macos: :tahoe' \
  '  app "Ink Pages.app"' \
  "  uninstall quit: \"$identifier\"" \
  "    \"~/Library/Preferences/$identifier.plist\"," \
  '    "~/Library/Preferences/com.martonpaulo.inktools.noteeditor.plist",' \
  '    regex(/^ink-pages-v(\d+(?:\.\d+)+(?:-beta\.\d+)?)$/i)'; do
  grep -qxF -- "$line" "$cask" || fail "missing line: $line"
done
# The app is universal: the cask names no processor (#951).
! grep -q 'depends_on arch' "$cask" || fail "the cask asks for one processor"

scripts/cask.sh --version 1.2 --sha256 "$SHA" > /dev/null 2>&1 && fail "a two-part version was accepted"
scripts/cask.sh --version 1.2.3 --sha256 ABC > /dev/null 2>&1 && fail "a short sha256 was accepted"
scripts/cask.sh --version 1.2.3-beta.4 --sha256 "$SHA" | grep -qxF '  version "1.2.3-beta.4"' || fail "a beta version was refused"

if command -v brew > /dev/null 2>&1; then
  brew style "$cask" > "$work/style.log" 2>&1 || { cat "$work/style.log" >&2; fail "brew style found offenses"; }
fi

tap="$work/tap"
mkdir -p "$tap/Casks"
git -C "$tap" init --quiet
echo 'cask "note-editor" do' > "$tap/Casks/note-editor.rb"
echo '{"other": "kept"}' > "$tap/cask_renames.json"
git -C "$tap" add .
git -C "$tap" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false \
  -c core.hooksPath=/dev/null commit --quiet -m "chore: start"
scripts/cask-tap.sh "$tap" 1.2.3 "$SHA"
cmp -s "$cask" "$tap/Casks/ink-pages.rb" || fail "the tap's cask differs from cask.sh's"
[[ ! -e $tap/Casks/note-editor.rb ]] || fail "the earlier cask stays in the tap"
python3 - "$tap/cask_renames.json" <<'PY' || fail "cask_renames.json is wrong"
import json, sys
sys.exit(json.load(open(sys.argv[1])) != {"note-editor": "ink-pages", "other": "kept"})
PY
staged=$(git -C "$tap" diff --cached --no-renames --name-status | sort | tr '\t\n' '  ')
[[ $staged == "A Casks/ink-pages.rb D Casks/note-editor.rb M cask_renames.json " ]] || fail "staged: $staged"
# The next release finds no earlier cask and keeps the rename.
scripts/cask-tap.sh "$tap" 1.2.4 "$SHA"
grep -qxF '  version "1.2.4"' "$tap/Casks/ink-pages.rb" || fail "a second release did not update the cask"
# A refused version leaves the tap's cask as it is.
scripts/cask-tap.sh "$tap" 1.2 "$SHA" > /dev/null 2>&1 && fail "cask-tap.sh accepted a two-part version"
grep -qxF '  version "1.2.4"' "$tap/Casks/ink-pages.rb" || fail "a refused version changed the cask"
echo "test-cask: ok"
