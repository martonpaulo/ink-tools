#!/usr/bin/env bash
# Writes one release's cask into a checkout of martonpaulo/homebrew-tap and stages it (#931):
# Casks/ink-pages.rb, and, while the tap still has the cask of the app's earlier name, its removal
# with the rename Homebrew reads (cask_renames.json), so `brew upgrade` moves an installed
# note-editor to ink-pages. The release workflow runs it; test-cask.sh checks it.
#
# Usage: scripts/cask-tap.sh <tap checkout> <version> <sha256>
set -euo pipefail

[[ $# -eq 3 ]] || { echo "usage: scripts/cask-tap.sh <tap checkout> <version> <sha256>" >&2; exit 2; }
tap=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."

cask=$(scripts/cask.sh --version "$2" --sha256 "$3")
printf '%s\n' "$cask" > "$tap/Casks/ink-pages.rb"
python3 - "$tap/cask_renames.json" <<'PY'
import json, pathlib, sys
path = pathlib.Path(sys.argv[1])
renames = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
renames["note-editor"] = "ink-pages"
path.write_text(json.dumps(renames, indent=2, sort_keys=True) + "\n", encoding="utf-8")
PY
git -C "$tap" rm --quiet --ignore-unmatch Casks/note-editor.rb
git -C "$tap" add Casks/ink-pages.rb cask_renames.json
